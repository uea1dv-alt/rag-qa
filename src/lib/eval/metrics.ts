import { validateCitations } from '../rag/citations'

/**
 * 评测的确定性指标（纯函数，不调模型）。
 *
 * 为什么这些不用 judge 评：命中率、召回率、引用编号是否越界，都是能算的。
 * 交给模型评只会引入噪声和成本，而且不可复现。
 */

export interface RetrievalMetrics {
  /** 去重后的 gold chunk 数 */
  goldCount: number
  /** 检索结果是否至少命中一个 gold；没有标 gold → null（不是 false） */
  hit: boolean | null
  /** 命中数 / gold 数；没有标 gold → null */
  recall: number | null
}

export function computeRetrievalMetrics(
  goldChunkIds: readonly string[],
  retrievedChunkIds: readonly string[],
): RetrievalMetrics {
  const gold = new Set(goldChunkIds.filter((id) => typeof id === 'string' && id.length > 0))
  if (gold.size === 0) return { goldCount: 0, hit: null, recall: null }

  const retrieved = new Set(retrievedChunkIds)
  let matched = 0
  for (const id of gold) {
    if (retrieved.has(id)) matched++
  }

  return { goldCount: gold.size, hit: matched > 0, recall: matched / gold.size }
}

export interface CitationStats {
  /** 回答里出现的不同引用编号数（合法 + 越界） */
  citedCount: number
  validCitedCount: number
  invalidCitedCount: number
}

export function computeCitationStats(answer: string, sourceCount: number): CitationStats {
  const { cited, valid, invalid } = validateCitations(answer, sourceCount)
  return {
    citedCount: cited.length,
    validCitedCount: valid.length,
    invalidCitedCount: invalid.length,
  }
}
