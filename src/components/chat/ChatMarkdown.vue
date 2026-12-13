<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

interface MarkdownBlock {
  key: string
  type: 'paragraph' | 'heading' | 'list' | 'quote' | 'code' | 'divider' | 'table'
  text?: string
  level?: number
  ordered?: boolean
  items?: string[]
  lang?: string
  headers?: string[]
  rows?: string[][]
}

const props = defineProps<{ text: string }>()

/**
 * 把 DSH 回复里最常见的 Markdown 拆成块级结构，再用 rich-text 渲染行内样式。
 * 不引入整包 markdown 解析器：手机端只需要标题/列表/引用/代码/粗斜体这些高频语法，
 * 而且块级结构必须自己拆，代码块才能单独做成可复制卡片。
 */
function inlineHtml(source: string): string {
  let text = source
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  text = text.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>')
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" class="md-link">$1</a>',
  )
  return text
}

function splitTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

/** 桌面端回复常用表格对齐参数；支持 `| a | b |` + 分隔行这种 GitHub 表格写法。 */
function isTableDelimiter(line: string): boolean {
  const cells = splitTableRow(line)
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

function parse(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const flushParagraph = () => {
    if (paragraph.length === 0) return
    blocks.push({
      key: `p-${blocks.length}`,
      type: 'paragraph',
      text: paragraph.join(' '),
    })
    paragraph = []
  }

  const flushList = () => {
    if (!list) return
    blocks.push({
      key: `l-${blocks.length}`,
      type: 'list',
      ordered: list.ordered,
      items: list.items,
    })
    list = null
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()

    const fence = trimmed.match(/^```([\w+-]*)\s*$/)
    if (fence) {
      flushParagraph()
      flushList()
      const lang = fence[1] ?? ''
      const code: string[] = []
      index += 1
      while (index < lines.length && !/^```/.test((lines[index] ?? '').trim())) {
        code.push(lines[index] ?? '')
        index += 1
      }
      blocks.push({
        key: `c-${blocks.length}`,
        type: 'code',
        lang: lang || 'code',
        text: code.join('\n'),
      })
      continue
    }

    if (trimmed === '') {
      flushParagraph()
      flushList()
      continue
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({
        key: `h-${blocks.length}`,
        type: 'heading',
        level: heading[1]?.length ?? 1,
        text: heading[2] ?? '',
      })
      continue
    }

    // 表格必须同时有表头和分隔行，避免把正文里偶然出现的竖线当成表格。
    if (trimmed.includes('|') && isTableDelimiter(lines[index + 1] ?? '')) {
      flushParagraph()
      flushList()
      const headers = splitTableRow(trimmed)
      const rows: string[][] = []
      index += 2
      while (index < lines.length) {
        const row = (lines[index] ?? '').trim()
        if (row === '' || !row.includes('|')) {
          index -= 1
          break
        }
        rows.push(splitTableRow(row))
        index += 1
      }
      blocks.push({ key: `t-${blocks.length}`, type: 'table', headers, rows })
      continue
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushParagraph()
      flushList()
      blocks.push({ key: `d-${blocks.length}`, type: 'divider' })
      continue
    }

    const quote = trimmed.match(/^>\s?(.*)$/)
    if (quote) {
      flushParagraph()
      flushList()
      blocks.push({
        key: `q-${blocks.length}`,
        type: 'quote',
        text: quote[1] ?? '',
      })
      continue
    }

    const bullet = trimmed.match(/^[-*+]\s+(.*)$/)
    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/)
    if (bullet || numbered) {
      flushParagraph()
      const ordered = Boolean(numbered)
      const value = (bullet?.[1] ?? numbered?.[1] ?? '').trim()
      if (!list || list.ordered !== ordered) {
        flushList()
        list = { ordered, items: [] }
      }
      list.items.push(value)
      continue
    }

    flushList()
    paragraph.push(trimmed)
  }

  flushParagraph()
  flushList()
  return blocks
}

const blocks = computed(() => parse(props.text))

const rendered = computed(() =>
  blocks.value.map((block) => ({
    ...block,
    html: block.text ? inlineHtml(block.text) : '',
    itemHtml: block.items ? block.items.map((item) => inlineHtml(item)) : [],
    headerHtml: block.headers ? block.headers.map((cell) => inlineHtml(cell)) : [],
    rowHtml: block.rows
      ? block.rows.map((row) => row.map((cell) => inlineHtml(cell)))
      : [],
  })),
)

function copyCode(code: string): void {
  uni.setClipboardData({
    data: code,
    success: () => uni.showToast({ title: '已复制', icon: 'none' }),
  })
}
</script>

<template>
  <view class="cw-md">
    <template v-for="block in rendered" :key="block.key">
      <view v-if="block.type === 'code'" class="cw-md-code">
        <view class="cw-md-code-head">
          <text class="cw-md-code-lang">{{ block.lang }}</text>
          <view class="cw-md-copy" role="button" aria-label="复制代码" @tap="copyCode(block.text || '')">
            <AppIcon name="copy" :size="13" tone="muted" />
            <text>复制</text>
          </view>
        </view>
        <scroll-view class="cw-md-code-body" scroll-x>
          <text class="cw-md-code-text" user-select>{{ block.text }}</text>
        </scroll-view>
      </view>

      <rich-text
        v-else-if="block.type === 'heading'"
        class="cw-md-heading"
        :class="`is-h${block.level}`"
        :nodes="block.html"
      />

      <rich-text v-else-if="block.type === 'paragraph'" class="cw-md-p" :nodes="block.html" />

      <view v-else-if="block.type === 'list'" class="cw-md-list">
        <view v-for="(item, index) in block.itemHtml" :key="index" class="cw-md-li">
          <text class="cw-md-marker">{{ block.ordered ? `${index + 1}.` : '•' }}</text>
          <rich-text class="cw-md-li-text" :nodes="item" />
        </view>
      </view>

      <view v-else-if="block.type === 'quote'" class="cw-md-quote">
        <rich-text class="cw-md-quote-text" :nodes="block.html" />
      </view>

      <scroll-view v-else-if="block.type === 'table'" class="cw-md-table-scroll" scroll-x>
        <view class="cw-md-table">
          <view class="cw-md-tr is-head">
            <view v-for="(cell, cellIndex) in block.headerHtml" :key="cellIndex" class="cw-md-th">
              <rich-text :nodes="cell" />
            </view>
          </view>
          <view v-for="(row, rowIndex) in block.rowHtml" :key="rowIndex" class="cw-md-tr">
            <view v-for="(cell, cellIndex) in row" :key="cellIndex" class="cw-md-td">
              <rich-text :nodes="cell" />
            </view>
          </view>
        </view>
      </scroll-view>

      <view v-else-if="block.type === 'divider'" class="cw-md-hr" />
    </template>
  </view>
</template>

<style scoped lang="scss">
.cw-md {
  user-select: text;
  -webkit-user-select: text;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  min-width: 0;
}

.cw-md-p,
.cw-md-heading,
.cw-md-li-text,
.cw-md-quote-text {
  color: inherit;
  font-size: inherit;
  line-height: inherit;
  word-break: break-word;
}

.cw-md-heading {
  font-weight: 650;
  color: var(--ink);
  line-height: 1.4;
}

.cw-md-heading.is-h1 {
  font-size: var(--text-lg);
  margin-top: 8rpx;
}

.cw-md-heading.is-h2 {
  font-size: var(--text-md);
  margin-top: 6rpx;
}

.cw-md-heading.is-h3,
.cw-md-heading.is-h4 {
  font-size: var(--text-sm);
  margin-top: 4rpx;
}

.cw-md-list {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.cw-md-li {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
}

.cw-md-marker {
  flex: none;
  min-width: 24rpx;
  color: var(--muted);
  font-size: inherit;
  line-height: inherit;
}

.cw-md-li-text {
  flex: 1;
  min-width: 0;
}

.cw-md-quote {
  padding: 6rpx 0 6rpx 20rpx;
  border-left: 5rpx solid var(--line-strong);
}

.cw-md-quote-text {
  color: var(--muted);
}

.cw-md-hr {
  height: 1rpx;
  background: var(--line);
}

.cw-md-table-scroll {
  width: 100%;
  border: 1rpx solid var(--line);
  border-radius: 18rpx;
  background: var(--surface);
  overflow: hidden;
}

.cw-md-table {
  display: table;
  min-width: 100%;
  border-collapse: collapse;
}

.cw-md-tr {
  display: table-row;
}

.cw-md-th,
.cw-md-td {
  display: table-cell;
  min-width: 160rpx;
  padding: 14rpx 18rpx;
  border-bottom: 1rpx solid var(--line);
  border-right: 1rpx solid var(--line);
  color: var(--ink-2);
  font-size: var(--text-xs);
  line-height: 1.5;
  text-align: left;
  vertical-align: top;
  white-space: normal;
}

.cw-md-th {
  background: var(--surface-2);
  color: var(--ink);
  font-weight: 600;
}

.cw-md-tr:last-child .cw-md-td {
  border-bottom: 0;
}

.cw-md-th:last-child,
.cw-md-td:last-child {
  border-right: 0;
}

.cw-md-code {
  display: flex;
  flex-direction: column;
  margin: 4rpx 0;
  border: 1rpx solid rgba(255, 255, 255, 0.06);
  border-radius: 20rpx;
  background: #0f172a;
  overflow: hidden;
}

.cw-md-code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 12rpx 20rpx;
  background: rgba(255, 255, 255, 0.04);
}

.cw-md-code-lang {
  color: #94a3b8;
  font-size: var(--text-xs);
  letter-spacing: 0.04em;
  text-transform: lowercase;
}

.cw-md-copy {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  color: #94a3b8;
  font-size: var(--text-xs);
}

.cw-md-code-body {
  padding: 18rpx 20rpx 22rpx;
  white-space: nowrap;
}

.cw-md-code-text {
  color: #e2e8f0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--text-xs);
  line-height: 1.6;
  white-space: pre;
}

.cw-md :deep(.md-inline-code) {
  padding: 2rpx 8rpx;
  border-radius: 8rpx;
  background: var(--surface-3);
  color: #0f172a;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--text-sm);
}

.cw-md :deep(.md-link) {
  color: var(--primary);
  text-decoration: underline;
}
</style>
