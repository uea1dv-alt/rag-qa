import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { summarizeRun, type SummaryResultInput } from './summary'

function result(overrides: Partial<SummaryResultInput> & { caseId: string }): SummaryResultInput {
  return {
    answerScore: 8,
    faithfulnessScore: 9,
    retrievalHit: true,
    retrievalRecall: 1,
    citedCount: 2,
    validCitedCount: 2,
    error: null,
    ...overrides,
  }
}

describe('评测运行汇总', () => {
  it('空运行：verdict = empty，所有均值为 null', () => {
    const summary = summarizeRun([], [])
    assert.equal(summary.verdict, 'empty')
    assert.equal(summary.totalCases, 0)
    assert.equal(summary.answerAvg, null)
    assert.equal(summary.faithfulnessAvg, null)
    assert.equal(summary.hitRate, null)
    assert.equal(summary.citationValidity, null)
  })

  it('全部测出且达标：passed，均值正确', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', answerScore: 8, faithfulnessScore: 9 }),
        result({ caseId: 'b', answerScore: 10, faithfulnessScore: 8 }),
      ],
    )
    assert.equal(summary.verdict, 'passed')
    assert.equal(summary.completedCount, 2)
    assert.equal(summary.answerAvg, 9)
    assert.equal(summary.faithfulnessAvg, 8.5)
    assert.equal(summary.hitRate, 1)
  })

  it('命中率算对了：一真一假 = 0.5 → below-threshold', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a' }),
        result({ caseId: 'b', retrievalHit: false, retrievalRecall: 0 }),
      ],
    )
    assert.equal(summary.hitRate, 0.5)
    assert.equal(summary.verdict, 'below-threshold')
    assert.deepEqual(summary.belowThreshold, ['hitRate'])
  })

  it('全部达标：passed', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', answerScore: 8, faithfulnessScore: 9 }),
        result({ caseId: 'b', answerScore: 9, faithfulnessScore: 8 }),
      ],
    )
    assert.equal(summary.verdict, 'passed')
    assert.equal(summary.answerAvg, 8.5)
    assert.equal(summary.faithfulnessAvg, 8.5)
    assert.equal(summary.hitRate, 1)
    assert.equal(summary.citationValidity, 1)
    assert.deepEqual(summary.belowThreshold, [])
  })

  it('只平均非 null；null 让 run 变成 incomplete', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', answerScore: 8, faithfulnessScore: 9 }),
        result({ caseId: 'b', answerScore: null, faithfulnessScore: null, error: 'judge 失败' }),
      ],
    )
    assert.equal(summary.verdict, 'incomplete')
    assert.equal(summary.partialCount, 1)
    assert.equal(summary.incompleteCount, 1)
    assert.equal(summary.answerAvg, 8) // 不是 4
    assert.equal(summary.answerScoredCount, 1)
    assert.equal(summary.faithfulnessAvg, 9)
    assert.equal(summary.faithfulnessScoredCount, 1)
  })

  it('只缺一个分数字段也算未测出', () => {
    const summary = summarizeRun(
      ['a'],
      [result({ caseId: 'a', answerScore: 8, faithfulnessScore: null })],
    )
    assert.equal(summary.verdict, 'incomplete')
    assert.equal(summary.partialCount, 1)
    assert.equal(summary.faithfulnessAvg, null)
  })

  it('0 分是有效测量，必须参与平均', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', answerScore: 0, faithfulnessScore: 0 }),
        result({ caseId: 'b', answerScore: 10, faithfulnessScore: 10 }),
      ],
    )
    assert.equal(summary.answerAvg, 5)
    assert.equal(summary.faithfulnessAvg, 5)
    assert.equal(summary.answerScoredCount, 2)
    assert.equal(summary.verdict, 'below-threshold')
    assert.deepEqual(summary.belowThreshold, ['answerAvg', 'faithfulnessAvg'])
  })

  it('还没跑的用例记为 missing，判定 incomplete', () => {
    const summary = summarizeRun(['a', 'b', 'c'], [result({ caseId: 'a' }), result({ caseId: 'b' })])
    assert.equal(summary.totalCases, 3)
    assert.equal(summary.completedCount, 2)
    assert.equal(summary.missingCount, 1)
    assert.equal(summary.incompleteCount, 1)
    assert.equal(summary.verdict, 'incomplete')
    assert.equal(summary.answerAvg, 8) // 只算已完成的两条
  })

  it('没有 gold 的用例 hit/recall 为 null，不拉低命中率', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', retrievalHit: true, retrievalRecall: 1 }),
        result({ caseId: 'b', retrievalHit: null, retrievalRecall: null }),
      ],
    )
    assert.equal(summary.hitRate, 1)
    assert.equal(summary.hitCaseCount, 1)
    assert.equal(summary.recallAvg, 1)
    assert.equal(summary.recallCaseCount, 1)
    assert.equal(summary.verdict, 'passed')
  })

  it('所有用例都没 gold：hitRate/recallAvg 为 null，不阻塞通过', () => {
    const summary = summarizeRun(
      ['a'],
      [result({ caseId: 'a', retrievalHit: null, retrievalRecall: null })],
    )
    assert.equal(summary.hitRate, null)
    assert.equal(summary.recallAvg, null)
    assert.equal(summary.verdict, 'passed')
  })

  it('引用有效率用 micro-average', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', citedCount: 1, validCitedCount: 1 }),
        result({ caseId: 'b', citedCount: 3, validCitedCount: 2 }),
      ],
    )
    assert.equal(summary.citationValidity, 3 / 4) // 不是 (1 + 2/3) / 2
    assert.equal(summary.verdict, 'below-threshold')
    assert.deepEqual(summary.belowThreshold, ['citationValidity'])
  })

  it('没有引用任何来源：citationValidity 为 null，不阻塞；单独计数', () => {
    const summary = summarizeRun(
      ['a'],
      [result({ caseId: 'a', citedCount: 0, validCitedCount: 0 })],
    )
    assert.equal(summary.citationValidity, null)
    assert.equal(summary.citedCaseCount, 0)
    assert.equal(summary.uncitedCaseCount, 1)
    assert.equal(summary.verdict, 'passed')
  })

  it('部分用例无引用：无引用那条不进引用统计', () => {
    const summary = summarizeRun(
      ['a', 'b'],
      [
        result({ caseId: 'a', citedCount: 2, validCitedCount: 2 }),
        result({ caseId: 'b', citedCount: 0, validCitedCount: 0 }),
      ],
    )
    assert.equal(summary.citationValidity, 1)
    assert.equal(summary.citedCaseCount, 1)
    assert.equal(summary.uncitedCaseCount, 1)
  })

  it('刚好等于阈值算通过', () => {
    const summary = summarizeRun(
      Array.from({ length: 10 }, (_, i) => `c${i}`),
      Array.from({ length: 10 }, (_, i) =>
        result({
          caseId: `c${i}`,
          answerScore: 7,
          faithfulnessScore: 8,
          retrievalHit: i < 7,
          retrievalRecall: i < 7 ? 1 : 0,
          citedCount: 20,
          validCitedCount: 19,
        }),
      ),
    )
    assert.equal(summary.hitRate, 0.7)
    assert.equal(summary.answerAvg, 7)
    assert.equal(summary.faithfulnessAvg, 8)
    assert.equal(summary.citationValidity, 0.95)
    assert.equal(summary.verdict, 'passed')
  })

  it('忽略不属于本次运行的 caseId', () => {
    const summary = summarizeRun(['a'], [result({ caseId: 'a' }), result({ caseId: 'z', answerScore: 0 })])
    assert.equal(summary.answerAvg, 8)
    assert.equal(summary.verdict, 'passed')
  })
})
