import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normalizeScore, parseJudgeVerdict } from './parse-judge'

const GOOD = JSON.stringify({
  answerScore: 8,
  answerReason: '与参考答案要点一致',
  faithfulnessScore: 9,
  faithfulnessReason: '均有资料支持',
})

describe('judge 分数归一化', () => {
  it('合法数字与数字字符串', () => {
    assert.equal(normalizeScore(8), 8)
    assert.equal(normalizeScore('8'), 8)
    assert.equal(normalizeScore(' 8 '), 8)
    assert.equal(normalizeScore('7.6'), 8)
  })

  it('四舍五入并 clamp 到 0–10', () => {
    assert.equal(normalizeScore(7.4), 7)
    assert.equal(normalizeScore(7.5), 8)
    assert.equal(normalizeScore(12), 10)
    assert.equal(normalizeScore(-3), 0)
    assert.equal(normalizeScore('99'), 10)
  })

  it('非法写法返回 null（不是 0）', () => {
    for (const bad of ['8/10', '8分', true, false, null, undefined, '', '  ', NaN, Infinity, [], {}, '1e2']) {
      assert.equal(normalizeScore(bad), null, `${String(bad)} 应为 null`)
    }
  })
})

describe('judge 输出解析', () => {
  it('干净 JSON', () => {
    assert.deepEqual(parseJudgeVerdict(GOOD), {
      answerScore: 8,
      answerReason: '与参考答案要点一致',
      faithfulnessScore: 9,
      faithfulnessReason: '均有资料支持',
      problems: [],
    })
  })

  it('带 ```json 围栏', () => {
    const raw = '```json\n' + GOOD + '\n```'
    const verdict = parseJudgeVerdict(raw)
    assert.equal(verdict.answerScore, 8)
    assert.equal(verdict.faithfulnessScore, 9)
    assert.deepEqual(verdict.problems, [])
  })

  it('前后有废话也能抠出 JSON', () => {
    const raw = `好的，评分如下：\n${GOOD}\n以上。`
    const verdict = parseJudgeVerdict(raw)
    assert.equal(verdict.answerScore, 8)
    assert.equal(verdict.faithfulnessScore, 9)
  })

  it('缺一个字段：保留另一个，缺的为 null', () => {
    const verdict = parseJudgeVerdict(
      JSON.stringify({ answerScore: 6, answerReason: '部分正确', faithfulnessReason: '无依据' }),
    )
    assert.equal(verdict.answerScore, 6)
    assert.equal(verdict.faithfulnessScore, null)
    assert.equal(verdict.faithfulnessReason, '无依据')
    assert.equal(verdict.problems.length, 1)
    assert.match(verdict.problems[0], /faithfulnessScore/)
  })

  it('非法分数保持 null，不记 0', () => {
    const verdict = parseJudgeVerdict(
      JSON.stringify({ answerScore: '8/10', answerReason: '还行', faithfulnessScore: null, faithfulnessReason: '' }),
    )
    assert.equal(verdict.answerScore, null)
    assert.equal(verdict.faithfulnessScore, null)
    assert.equal(verdict.answerReason, '还行')
    assert.equal(verdict.faithfulnessReason, null)
    assert.equal(verdict.problems.length, 3)
  })

  it('0 分是合法测量，不等于缺失', () => {
    const verdict = parseJudgeVerdict(
      JSON.stringify({ answerScore: 0, answerReason: '完全答错', faithfulnessScore: 0, faithfulnessReason: '编造' }),
    )
    assert.equal(verdict.answerScore, 0)
    assert.equal(verdict.faithfulnessScore, 0)
    assert.deepEqual(verdict.problems, [])
  })

  it('完全不是 JSON：全部 null 且有说明', () => {
    const verdict = parseJudgeVerdict('我觉得答得不错')
    assert.equal(verdict.answerScore, null)
    assert.equal(verdict.faithfulnessScore, null)
    assert.equal(verdict.problems.length, 1)
  })

  it('JSON 数组或裸值不接受', () => {
    assert.equal(parseJudgeVerdict('[1,2,3]').answerScore, null)
    assert.equal(parseJudgeVerdict('8').answerScore, null)
  })
})
