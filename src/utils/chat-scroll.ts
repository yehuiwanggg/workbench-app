/**
 * 手指按住滚动区时，连续上滑累计超过这个像素就停止自动贴底。
 * 用累计值而不是单次回调的差值：慢速上滑每次滚动事件只有几像素，单次阈值永远够不着，
 * 结果就是用户明明在往上翻，流式输出还是把人一直拖回底部。
 */
export const FOLLOW_RELEASE_THRESHOLD = 12

/** 连续上滑距离：向上滚累加，向下滚或来回抖动清零。 */
export function accumulateUpwardScroll(accumulated: number, delta: number): number {
  if (delta >= 0) return 0
  return accumulated - delta
}

/** 连续上滑是否已经够得上停止自动贴底。 */
export function shouldReleaseFollow(accumulated: number): boolean {
  return accumulated >= FOLLOW_RELEASE_THRESHOLD
}

/**
 * 没有触摸事件可依赖时的兜底判断：单次滚动回退超过这个像素就认为用户在往上翻。
 * 这个路径分不清「用户拖动」和「正文变短」，所以阈值比累计路径大得多。
 */
export const FOLLOW_RELEASE_FALLBACK_DELTA = 24