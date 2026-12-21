import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { assertEmbedding, toVectorLiteral } from './vector'

function vec(dim: number, fill = 0.5): number[] {
  return Array.from({ length: dim }, () => fill)
}

describe('向量校验与格式化', () => {
  it('合法向量格式化成 [v1,v2,...]', () => {
    const v = vec(4, 0.25)
    assert.equal(toVectorLiteral(v, 4), '[0.25,0.25,0.25,0.25]')
  })

  it('保留小数精度，不添加空格', () => {
    assert.equal(toVectorLiteral([0.123456, -0.5], 2), '[0.123456,-0.5]')
  })

  it('维度不符必须抛异常', () => {
    assert.throws(() => assertEmbedding(vec(1023)), /期望 1024，实际 1023/)
    assert.throws(() => toVectorLiteral(vec(3), 4), /维度不符/)
  })

  it('非数组必须抛异常', () => {
    assert.throws(() => assertEmbedding('embedded'), /不是数组/)
    assert.throws(() => assertEmbedding(null), /不是数组/)
  })

  it('含 NaN / Infinity / 非数字必须抛异常', () => {
    const withNaN = vec(4)
    withNaN[2] = Number.NaN
    assert.throws(() => assertEmbedding(withNaN, 4), /第 2 个数/)

    const withInf = vec(4)
    withInf[0] = Number.POSITIVE_INFINITY
    assert.throws(() => assertEmbedding(withInf, 4), /第 0 个数/)

    assert.throws(() => assertEmbedding([0.1, '0.2', 0.3, 0.4], 4), /第 1 个数/)
  })
})
