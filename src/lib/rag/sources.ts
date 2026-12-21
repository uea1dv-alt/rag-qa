/**
 * 检索结果 → 带引用编号的来源。
 *
 * 纯函数单独放一个文件：不碰数据库、不读环境变量，测试和客户端都能直接引用类型。
 */

export interface SimilarChunkShape {
  id: string
  documentId: string
  documentTitle: string
  chunkIndex: number
  headingPath: string
  content: string
  /** 余弦距离：越小越相似 */
  distance: number
}

export interface RetrievedSource extends Omit<SimilarChunkShape, 'distance'> {
  /** 引用编号，从 1 开始，与回答里的 `[n]` 对应 */
  n: number
  /** 余弦相似度（= 1 - 余弦距离），越大越相似 */
  score: number
}

export function toRetrievedSources(rows: SimilarChunkShape[]): RetrievedSource[] {
  return rows.map((row, index) => ({
    n: index + 1,
    id: row.id,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    chunkIndex: row.chunkIndex,
    headingPath: row.headingPath,
    content: row.content,
    score: 1 - row.distance,
  }))
}
