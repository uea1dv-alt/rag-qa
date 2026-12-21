import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { splitCitationSegments, validateCitations } from './citations'

describe('引用校验', () => {
  it('合法引用按首次出现顺序去重', () => {
    const result = validateCitations('甲 [2] 乙 [1] 丙 [2] 丁 [1]', 3)
    assert.deepEqual(result, { cited: [2, 1], valid: [2, 1], invalid: [] })
  })

  it('越界编号单独归类', () => {
    const result = validateCitations('说法 [1]，又说 [9]，还有 [0]', 3)
    assert.deepEqual(result.cited, [1, 9])
    assert.deepEqual(result.valid, [1])
    assert.deepEqual(result.invalid, [9])
  })

  it('[01]、【1】、[1,2]、[0] 都不算引用', () => {
    assert.deepEqual(validateCitations('【1】 [01] [1,2] [0] 都不是引用', 5).cited, [])
  })

  it('没有引用时返回空', () => {
    assert.deepEqual(validateCitations('资料里没有提到这件事。', 3), {
      cited: [],
      valid: [],
      invalid: [],
    })
  })

  it('引用紧贴中文标点也能识别', () => {
    const result = validateCitations('这是结论[1]。另一个结论[2]！', 2)
    assert.deepEqual(result.valid, [1, 2])
  })
})

describe('引用渲染分段', () => {
  it('文本和有效引用交替拆开', () => {
    assert.deepEqual(splitCitationSegments('结论[1]，补充[2]。', 2), [
      { type: 'text', text: '结论' },
      { type: 'citation', n: 1, raw: '[1]' },
      { type: 'text', text: '，补充' },
      { type: 'citation', n: 2, raw: '[2]' },
      { type: 'text', text: '。' },
    ])
  })

  it('越界引用留在普通文本里，不生成可点击段', () => {
    assert.deepEqual(splitCitationSegments('结论[9]，来源[1]', 1), [
      { type: 'text', text: '结论[9]，来源' },
      { type: 'citation', n: 1, raw: '[1]' },
    ])
  })

  it('没有任何引用时整段原样返回', () => {
    assert.deepEqual(splitCitationSegments('纯文本', 3), [{ type: 'text', text: '纯文本' }])
  })

  it('流式途中的半个引用 [1 当普通文本', () => {
    assert.deepEqual(splitCitationSegments('结论[1', 3), [{ type: 'text', text: '结论[1' }])
  })
})
