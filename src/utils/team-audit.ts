const AUDIT_ACTION_LABELS: Record<string, string> = {
  'org.member_add': '添加成员',
  'org.member_update': '修改成员角色',
  'org.member_remove': '移除成员',
  'org.member_leave': '退出组织',
  'project.create': '创建项目',
  'project.update': '修改项目',
  'project.archive': '归档项目',
  'project.share': '分享项目',
  'project.share_update': '调整分享权限',
  'project.share_remove': '取消项目分享',
  'work_item.create': '创建工作项',
  'work_item.update': '修改工作项',
  'work_item.submit': '提交评审',
  'work_item.accept': '评审通过',
  'work_item.reject': '退回修改',
  'work_item.archive': '归档工作项',
  'work_item.comment': '评论工作项',
  'work_item.comment_delete': '删除工作项评论',
  'queued_task.create': '创建离线任务',
  'queued_task.cancel': '取消离线任务',
  'queued_task.done': '离线任务完成',
  'queued_task.failed': '离线任务失败',
  'auth.register': '注册账号',
  'auth.login': '登录',
  'device.bind': '绑定设备',
  'device.revoke': '移除设备',
  'device.revoke_grant': '撤销设备授权',
  'pairing.confirm': '确认配对',
  'workbench.register': '注册工作台',
  'workbench.remove': '移除工作台',
}

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action
}

export function auditActorName(entry: { actorDisplayName: string; actorUsername: string }): string {
  return entry.actorDisplayName || entry.actorUsername || '系统'
}

const AUDIT_TARGET_LABELS: Record<string, string> = {
  user: '成员',
  project: '项目',
  work_item: '工作项',
  queued_task: '离线任务',
}

export function auditTargetLabel(targetType: string | null): string {
  if (!targetType) return ''
  return AUDIT_TARGET_LABELS[targetType] ?? targetType
}
