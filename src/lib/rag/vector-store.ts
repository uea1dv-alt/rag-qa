import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '../config'
import { prisma } from '../db'
import type { ChunkDraft } from './chunk'
import { toVectorLiteral } from './vector'

/**
 * 全项目**唯一**直接读写 pgvector 列的文件。
 *
 * 为什么集中在这里：Prisma 6 的 Client 不认识 `Unsupported("vector(1024)")` 列，
 * 向量读写只能用原生 SQL。集中成一个模块，方便检查每条 SQL 都是参数化的
 * （${...} 占位，永远不做字符串拼接），也不会有人不小心 SELECT * 把 1024 个浮点数拖回来。
 */

export interface InsertDocumentInput {
  title: string
  sourceType: string
  fileName: string | null
  charCount: number
  chunks: ChunkDraft[]
  vectors: number[][]
  /** 可选：固定文档 id（示例数据脚本用，普通入库走数据库默认 cuid） */
  documentId?: string
  /** 可选：固定切块 id（同上）；不传则每条生成随机 UUID */
  chunkIds?: string[]
}

/**
 * 原子入库：文档行 + 全部切块向量在一个事务里。
 * 为什么必须原子：半篇入库的文档「搜得到一半、缺一半」，不报错但答案会悄悄出错。
 */
export async function insertDocumentWithChunks(input: InsertDocumentInput) {
  const { chunks, vectors } = input
  if (chunks.length === 0) throw new Error('没有可入库的切块')
  if (chunks.length !== vectors.length) {
    throw new Error(`切块数（${chunks.length}）与向量数（${vectors.length}）不一致`)
  }

  // 进 SQL 之前先把每条向量校验+转成文本字面量；任何一条非法都会在写库前抛异常
  const literals = vectors.map((vector) => toVectorLiteral(vector))
  const chunkIds = input.chunkIds ?? chunks.map(() => randomUUID())
  if (chunkIds.length !== chunks.length) {
    throw new Error(`切块数（${chunks.length}）与预设 chunk id 数（${chunkIds.length}）不一致`)
  }
  if (new Set(chunkIds).size !== chunkIds.length) {
    throw new Error('预设 chunk id 不能重复')
  }

  return prisma.$transaction(async (tx) => {
    const document = await tx.document.create({
      data: {
        ...(input.documentId ? { id: input.documentId } : {}),
        title: input.title,
        sourceType: input.sourceType,
        fileName: input.fileName,
        charCount: input.charCount,
        chunkCount: chunks.length,
        embeddingModel: EMBEDDING_MODEL,
        embeddingDimensions: EMBEDDING_DIMENSIONS,
      },
    })

    // 多行 INSERT，每一列都是绑定参数；向量文本先 ::vector 转成列类型
    const rows = chunks.map(
      (chunk, i) =>
        Prisma.sql`(${chunkIds[i]}, ${document.id}, ${chunk.index}, ${chunk.headingPath}, ${chunk.content}, ${literals[i]}::vector)`,
    )
    await tx.$executeRaw`
      INSERT INTO "Chunk" ("id", "documentId", "chunkIndex", "headingPath", "content", "embedding")
      VALUES ${Prisma.join(rows)}
    `

    return document
  })
}

/**
 * 知识库里有没有可检索的切块（模型/维度与当前配置一致的文档）。
 * 只做 count，不取向量；用来在空库时跳过 embedding 调用。
 */
export async function hasSearchableChunks(): Promise<boolean> {
  const count = await prisma.chunk.count({
    where: {
      document: {
        embeddingModel: EMBEDDING_MODEL,
        embeddingDimensions: EMBEDDING_DIMENSIONS,
      },
    },
  })
  return count > 0
}

export interface SimilarChunkRow {
  id: string
  documentId: string
  documentTitle: string
  chunkIndex: number
  headingPath: string
  content: string
  /** 余弦距离（0 最相似，2 最不相似） */
  distance: number
}

/**
 * 向量相似度 top-k 检索（余弦距离 `<=>`，越小越相似）。
 * 只比较与当前 EMBEDDING_MODEL / 维度一致的文档，防止混用不同模型的向量。
 */
export async function searchSimilarChunks(
  queryVector: number[],
  topK: number,
): Promise<SimilarChunkRow[]> {
  const literal = toVectorLiteral(queryVector)

  const rows = await prisma.$queryRaw<
    Array<{
      id: string
      documentId: string
      documentTitle: string
      chunkIndex: number
      headingPath: string
      content: string
      distance: number | string | Prisma.Decimal
    }>
  >`
    SELECT
      c."id",
      c."documentId",
      d."title" AS "documentTitle",
      c."chunkIndex",
      c."headingPath",
      c."content",
      (c."embedding" <=> ${literal}::vector) AS "distance"
    FROM "Chunk" c
    JOIN "Document" d ON d."id" = c."documentId"
    WHERE c."embedding" IS NOT NULL
      AND d."embeddingModel" = ${EMBEDDING_MODEL}
      AND d."embeddingDimensions" = ${EMBEDDING_DIMENSIONS}
    ORDER BY c."embedding" <=> ${literal}::vector ASC
    LIMIT ${topK}
  `

  return rows.map((row) => ({
    id: row.id,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    chunkIndex: Number(row.chunkIndex),
    headingPath: row.headingPath,
    content: row.content,
    distance: Number(row.distance),
  }))
}
