#!/usr/bin/env node
/**
 * 生成并发布 wgt 热更新资源包。
 *
 * 用法：
 *   node scripts/publish-wgt.mjs --dry-run          # 只本地生成 + 算 sha256，不上传
 *   node scripts/publish-wgt.mjs                    # 生成并上传，更新 ECS 上的 latest.json
 *   node scripts/publish-wgt.mjs --changelog "修复xxx" --changelog "调整yyy"
 *
 * 约定：
 * - 每次发 wgt 前先把 src/manifest.json 的 versionCode 加 1，否则手机会把它当成旧包忽略；
 * - latest.json 里只追加 wgt 字段，APK 主版本信息保持不动；
 * - 上传后保留 latest-<旧版本>-<时间>.json 备份。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const args = process.argv.slice(2)

function arg(name, fallback = '') {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback
}

function argAll(name) {
  const values = []
  args.forEach((item, index) => {
    if (item === `--${name}` && index + 1 < args.length) values.push(args[index + 1])
  })
  return values
}

const dryRun = args.includes('--dry-run') || args.includes('--no-upload')
const host = arg('host', process.env.WB_ECS_HOST ?? '')
const user = arg('user', process.env.WB_ECS_USER ?? 'root')
const keyPath = arg('key', process.env.WB_ECS_KEY ?? join(homedir(), '.ssh', 'wb_ecs'))
const appId = arg('app-id', process.env.WB_APP_ID ?? '__UNI__99DA4AF')
const remoteDir = arg(
  'remote-dir',
  process.env.WB_RELEASE_DIR ?? `/www/workbench/releases/${appId}/android`,
)
const hbuilderx = arg('hbuilderx', process.env.HBUILDERX_CLI ?? 'D:\\HBuilderX\\cli.exe')
const projectRoot = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const manifestPath = join(projectRoot, 'src', 'manifest.json')

if (!existsSync(manifestPath)) {
  console.error(`找不到 ${manifestPath}，请在 workbench-app 仓库里运行`)
  process.exit(1)
}
if (!dryRun && !host) {
  console.error('未指定 ECS 主机：用 --host 或 WB_ECS_HOST 指定')
  process.exit(1)
}
if (!dryRun && !existsSync(keyPath)) {
  console.error(`找不到 SSH 私钥 ${keyPath}；用 --key 指定，或先加 --dry-run 只本地生成`)
  process.exit(1)
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const versionCode = Number(manifest.versionCode)
const versionName = String(manifest.versionName ?? '')
if (!Number.isSafeInteger(versionCode) || versionCode <= 0) {
  console.error('src/manifest.json 的 versionCode 不合法')
  process.exit(1)
}

const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
const fileName = arg('name', `${appId}__${stamp}__v${versionCode}.wgt`)
const outDir = arg('out', join(projectRoot, 'unpackage', 'release'))
const outPath = join(outDir, fileName)

console.log(`[wgt] 本地打包 ${versionName}（${versionCode}）→ ${outPath}`)
const build = spawnSync(
  hbuilderx,
  ['publish', 'app-android', '--type', 'wgt', '--project', projectRoot, '--name', fileName, '--path', outDir],
  { stdio: 'inherit' },
)
if (build.status !== 0) {
  console.error(`[wgt] HBuilderX 打包失败（exit ${build.status ?? 'unknown'}）`)
  process.exit(build.status ?? 1)
}
if (!existsSync(outPath)) {
  console.error(`[wgt] 打包成功但没找到产物：${outPath}`)
  process.exit(1)
}

const bytes = readFileSync(outPath)
const sha256 = createHash('sha256').update(bytes).digest('hex')
const fileSize = bytes.length
console.log(`[wgt] 产物 ${(fileSize / 1024 / 1024).toFixed(2)} MB  sha256=${sha256}`)

// 远端是 Linux，路径必须用正斜杠；脚本在 Windows 上跑，node:path 的 join 会拼出反斜杠，
// 远端会把它当成文件名的一部分，读到不存在的 latest.json。
const posixJoin = (...parts) =>
  parts
    .filter((part) => part !== undefined && part !== '')
    .map((part, index) => (index === 0 ? String(part).replace(/\/+$/, '') : String(part).replace(/^\/+/, '')))
    .join('/')

function run(command, commandArgs, options = {}) {
  return spawnSync(command, commandArgs, { encoding: 'utf8', ...options })
}

function ssh(command) {
  return run('ssh', ['-i', keyPath, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', `${user}@${host}`, command])
}

function scp(local, remote) {
  return run('scp', ['-i', keyPath, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', local, `${user}@${host}:${remote}`])
}

if (dryRun) {
  console.log('[wgt] --dry-run：跳过上传。上传时执行：')
  console.log(`  scp -i "${keyPath}" "${outPath}" ${user}@${host || '<host>'}:${remoteDir}/`)
  process.exit(0)
}

const remoteLatest = ssh(`cat ${JSON.stringify(posixJoin(remoteDir, 'latest.json'))}`)
if (remoteLatest.status !== 0) {
  console.error(`[wgt] 读取远端 latest.json 失败：${(remoteLatest.stderr || '').trim()}`)
  process.exit(1)
}

let latest
try {
  latest = JSON.parse(remoteLatest.stdout)
} catch {
  console.error('[wgt] 远端 latest.json 不是合法 JSON，已中止（避免覆盖损坏的清单）')
  process.exit(1)
}

const previous = latest.wgt && typeof latest.wgt === 'object' ? latest.wgt : null
if (previous && Number(previous.versionCode) >= versionCode && !args.includes('--force')) {
  console.error(
    `[wgt] 远端已有更新的资源包（${previous.versionName ?? previous.versionCode}），` +
      '先把 src/manifest.json 的 versionCode 加 1，或加 --force 覆盖',
  )
  process.exit(1)
}

const changelog = argAll('changelog')
const next = {
  ...latest,
  wgt: {
    versionCode,
    versionName,
    fileName,
    fileSize,
    sha256,
    ...(changelog.length > 0 ? { changelog } : {}),
    publishedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  },
}

const backupName = `latest-${latest.versionName ?? String(latest.versionCode)}-${stamp}.json`
const tempJson = join(outDir, `${fileName}.latest.json`)
writeFileSync(tempJson, `${JSON.stringify(next, null, 2)}\n`, 'utf8')

console.log(`[wgt] 上传资源包到 ${user}@${host}:${remoteDir}/`)
const upload = scp(outPath, posixJoin(remoteDir, fileName))
if (upload.status !== 0) {
  console.error(`[wgt] 资源包上传失败：${(upload.stderr || '').trim()}`)
  process.exit(1)
}

const uploadJson = scp(tempJson, posixJoin(remoteDir, `${fileName}.latest.json`))
if (uploadJson.status !== 0) {
  console.error(`[wgt] latest.json 上传失败：${(uploadJson.stderr || '').trim()}`)
  process.exit(1)
}

// 备份旧清单后原子替换；远端 mv 是同一分区内的原子操作。
const swap = ssh(
  `cd ${JSON.stringify(remoteDir)} && cp -f latest.json ${JSON.stringify(backupName)} && ` +
    `mv -f ${JSON.stringify(`${fileName}.latest.json`)} latest.json && ` +
    `rm -f ${JSON.stringify(`${fileName}.latest.json`)}`,
)
if (swap.status !== 0) {
  console.error(`[wgt] 替换 latest.json 失败：${(swap.stderr || '').trim()}`)
  process.exit(1)
}

const published = ssh(`cat ${JSON.stringify(posixJoin(remoteDir, 'latest.json'))}`)
if (published.status !== 0) {
  console.error('[wgt] 已替换但读取校验失败，请手动检查远端 latest.json')
  process.exit(1)
}
try {
  const verify = JSON.parse(published.stdout)
  if (verify?.wgt?.fileName !== fileName) {
    console.error('[wgt] 远端 latest.json 校验不一致，请手动检查')
    process.exit(1)
  }
} catch {
  console.error('[wgt] 远端 latest.json 校验失败，请手动检查')
  process.exit(1)
}

console.log('[wgt] 完成：')
console.log(`  资源包  ${posixJoin(remoteDir, fileName)}`)
console.log(`  备份    ${posixJoin(remoteDir, backupName)}`)
console.log(`  校验    curl "http://${host}:8790/cp/v1/apps/${appId}/releases/latest?platform=android"`)
console.log('[wgt] 手机端下次检查更新会提示安装，安装后自动重启。')
