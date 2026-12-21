import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseEmbeddingResponse } from './embeddings'

function vec(fill: number): number[] {
  return Array.from({ length: 1024 }, () => fill)
}

function item(index: number, fill: number) {
  return { index, embedding: vec(fill) }
}

describe('embedding 响应解析', () => {
  it('按 index 还原输入顺序（即使响应乱序）', () => {
    const body = { data: [item(1, 0.2), item(0, 0.1)] }
    const vectors = parseEmbeddingResponse(body, 2)
    assert.equal(vectors.length, 2)
    assert.equal(vectors[0][0], 0.1)
    assert.equal(vectors[1][0], 0.2)
  })

  it('条数不符抛异常', () => {
    assert.throws(() => parseEmbeddingResponse({ data: [item(0, 0.1)] }, 2), /条数不符/)
    assert.throws(() => parseEmbeddingResponse({ data: [item(0, 0.1), item(1, 0.2)] }, 1), /条数不符/)
  })

  it('缺少 data 数组抛异常', () => {
    assert.throws(() => parseEmbeddingResponse(null, 1), /缺少 data/)
    assert.throws(() => parseEmbeddingResponse({}, 1), /缺少 data/)
    assert.throws(() => parseEmbeddingResponse({ data: 'x' }, 1), /缺少 data/)
  })

  it('index 缺失、重复、越界、非整数都拒绝', () => {
    assert.throws(() => parseEmbeddingResponse({ data: [item(1, 0.1)] }, 1), /非法 index/)
    assert.throws(() => parseEmbeddingResponse({ data: [item(0, 0.1), item(0, 0.2)] }, 2), /重复的 index/)
    assert.throws(() => parseEmbeddingResponse({ data: [item(0, 0.1), item(2, 0.2)] }, 2), /非法 index/)
    assert.throws(() => parseEmbeddingResponse({ data: [{ index: 0.5, embedding: vec(1) }] }, 1), /非法 index/)
  })

  it('维度不是 1024 或含非法数字，抛异常', () => {
    const wrongDim = { data: [{ index: 0, embedding: [0.1, 0.2] }] }
    assert.throws(() => parseEmbeddingResponse(wrongDim, 1), /维度不符/)
    const withNaN = { data: [{ index: 0, embedding: vec(1).map((_, i) => (i === 5 ? NaN : 1)) }] }
    assert.throws(() => parseEmbeddingResponse(withNaN, 1), /不是有限数/)
  })

  it('条目不是对象抛异常', () => {
    assert.throws(() => parseEmbeddingResponse({ data: [null] }, 1), /非法条目/)
  })
})
