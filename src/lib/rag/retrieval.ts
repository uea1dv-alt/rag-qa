import { DEFAULT_TOP_K, MAX_TOP_K } from '../config'
import { embedTexts } from './embeddings'
import { toRetrievedSources, type RetrievedSource } from './sources'
import { hasSearchableChunks, searchSimilarChunks } from './vector-store'

/**
 * 问题 → 向量 → pgvector 相似度 top-k → 带 `[n]` 编号的来源。
 *
 * 知识库为空时直接返回 []，连 embedding 都不调（省一次请求/费用）。
 */
export async function retrieveForQuestion(
  question: string,
  topK: number = DEFAULT_TOP_K,
): Promise<RetrievedSource[]> {
  const trimmed = question.trim()
  if (!trimmed) throw new Error('问题不能为空')
  if (!Number.isInteger(topK) || topK < 1 || topK > MAX_TOP_K) {
    throw new Error(`topK 必须是 1–${MAX_TOP_K} 的整数`)
  }

  if (!(await hasSearchableChunks())) return []

  const [queryVector] = await embedTexts([trimmed])
  const rows = await searchSimilarChunks(queryVector, topK)
  return toRetrievedSources(rows)
}
