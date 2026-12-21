import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { computeCitationStats, computeRetrievalMetrics } from './metrics'

describe('检索指标', () => {
  it('命中部分 gold：hit 为 true，recall 为命中比例', () => {
    assert.deepEqual(computeRetrievalMetrics(['a', 'b'], ['x', 'a', 'y']), {
      goldCount: 2,
      hit: true,
      recall: 0.5,
    })
  })

  it('一个都没命中：hit 为 false，recall 为 0', () => {
    assert.deepEqual(computeRetrievalMetrics(['a', 'b'], ['x', 'y']), {
      goldCount: 2,
      hit: false,
      recall: 0,
    })
  })

  it('全部命中', () => {
    assert.deepEqual(computeRetrievalMetrics(['a', 'b'], ['b', 'a', 'c']), {
      goldCount: 2,
      hit: true,
      recall: 1,
    })
  })

  it('没有 gold：hit / recall 为 null（不是 false / 0）', () => {
    assert.deepEqual(computeRetrievalMetrics([], ['a', 'b']), {
      goldCount: 0,
      hit: null,
      recall: null,
    })
  })

  it('重复的 gold / retrieved 不重复计数', () => {
    assert.deepEqual(computeRetrievalMetrics(['a', 'a', ''], ['a', 'a', 'a']), {
      goldCount: 1,
      hit: true,
      recall: 1,
    })
  })
})

describe('引用统计', () => {
  it('区分合法与越界引用', () => {
    assert.deepEqual(computeCitationStats('结论[1]，又见[3]，还有[9]。', 3), {
      citedCount: 3,
      validCitedCount: 2,
      invalidCitedCount: 1,
    })
  })

  it('重复引用只算一次', () => {
    assert.deepEqual(computeCitationStats('甲[2] 乙[2] 丙[1]', 2), {
      citedCount: 2,
      validCitedCount: 2,
      invalidCitedCount: 0,
    })
  })

  it('没有引用：全为 0', () => {
    assert.deepEqual(computeCitationStats('资料没提到，无法回答。', 3), {
      citedCount: 0,
      validCitedCount: 0,
      invalidCitedCount: 0,
    })
  })
})
