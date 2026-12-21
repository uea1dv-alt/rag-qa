import { EMBEDDING_DIMENSIONS } from '../config'

/**
 * 向量校验与文本格式化。
 *
 * 为什么要自己校验维度：数据库的那一列虽然是 vector(1024)（第二道防线），
 * 但维度不对时报的是 pgvector 的类型错误，很难看出到底是哪来的向量。
 * 在进 SQL 之前先拦住，错误信息能直接说「期望 1024、实际 N」。
 */

/** 校验任意值是不是合法的 embedding 向量，返回收紧类型后的 number[] */
export function assertEmbedding(vector: unknown, expectedDimension = EMBEDDING_DIMENSIONS): number[] {
  if (!Array.isArray(vector)) {
    throw new Error('向量不是数组：embedding 服务返回了意外格式')
  }
  if (vector.length !== expectedDimension) {
    throw new Error(`向量维度不符：期望 ${expectedDimension}，实际 ${vector.length}`)
  }
  for (let i = 0; i < vector.length; i++) {
    const value = vector[i]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`向量的第 ${i} 个数不是有限数：${String(value)}`)
    }
  }
  return vector as number[]
}

/**
 * 把向量转成 pgvector 接受的文本字面量 `[v1,v2,...]`。
 *
 * 这个字符串只作为**参数**传给 `$executeRaw`/`$queryRaw` 模板里的 `${literal}::vector`，
 * 由数据库驱动做参数绑定 —— 绝不拼进 SQL 字符串里。
 */
export function toVectorLiteral(vector: number[], expectedDimension = EMBEDDING_DIMENSIONS): string {
  const checked = assertEmbedding(vector, expectedDimension)
  return `[${checked.join(',')}]`
}
