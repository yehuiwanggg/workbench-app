import { describe, expect, it } from 'vitest'
import {
  DEFAULT_QUICK_PHRASES,
  MAX_QUICK_PHRASE_LENGTH,
  MAX_QUICK_PHRASES,
  normalizeQuickPhrases,
  quoteDraft,
} from '@/services/quick-phrases'

describe('quick-phrases', () => {
  it('去空、去重、限长、限数量，空列表回退默认值', () => {
    expect(normalizeQuickPhrases(null)).toEqual(DEFAULT_QUICK_PHRASES)
    expect(normalizeQuickPhrases([])).toEqual(DEFAULT_QUICK_PHRASES)
    expect(normalizeQuickPhrases([' 继续 ', '继续', '', 3, '跑测试'])).toEqual(['继续', '跑测试'])
    const long = 'a'.repeat(MAX_QUICK_PHRASE_LENGTH + 20)
    expect(normalizeQuickPhrases([long])[0]).toHaveLength(MAX_QUICK_PHRASE_LENGTH)
    const many = Array.from({ length: MAX_QUICK_PHRASES + 5 }, (_, index) => `第${index}条`)
    expect(normalizeQuickPhrases(many)).toHaveLength(MAX_QUICK_PHRASES)
  })

  it('引用草稿最多保留 6 行并加上引用前缀', () => {
    const quote = quoteDraft('第一行\n第二行\n第三行\n第四行\n第五行\n第六行\n第七行')
    expect(quote.split('\n')).toHaveLength(6)
    expect(quote).toBe('> 第一行\n> 第二行\n> 第三行\n> 第四行\n> 第五行\n> 第六行')
  })
})
