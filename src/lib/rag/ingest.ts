import { z } from 'zod'
import { MAX_CHUNKS, MAX_DOC_CHARS, MAX_TITLE_CHARS } from '../config'
import { describeError } from '../errors'
import { chunkMarkdown } from './chunk'
import { embedTexts } from './embeddings'
import { insertDocumentWithChunks } from './vector-store'

/**
 * 文档入库：切块 → 向量化 → 原子写库。
 * 任何一步失败都不写库；尤其「切块数超上限」要在调 embedding **之前**拒绝，不白花钱。
 */

export const ingestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, '标题不能为空')
    .max(MAX_TITLE_CHARS, `标题最多 ${MAX_TITLE_CHARS} 字`),
  text: z
    .string()
    .min(1, '文档内容不能为空')
    .max(MAX_DOC_CHARS, `文档最多 ${MAX_DOC_CHARS} 字符`),
  sourceType: z.enum(['paste', 'upload'], { message: 'sourceType 只能是 paste 或 upload' }),
  fileName: z.string().trim().max(200, '文件名最多 200 字').optional(),
})

export type IngestInput = z.infer<typeof ingestSchema>

/** 带 HTTP 状态码的业务错误，路由层直接按 status 返回 */
export class IngestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export async function ingestDocument(input: IngestInput, options: { idPrefix?: string } = {}) {
  const chunks = chunkMarkdown(input.text)
  if (chunks.length === 0) {
    throw new IngestError('文档没有可入库的文本', 400)
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new IngestError(
      `文档切出 ${chunks.length} 块，超过上限 ${MAX_CHUNKS} 块；请拆分或精简后再入库`,
      413,
    )
  }

  let vectors: number[][]
  try {
    vectors = await embedTexts(chunks.map((chunk) => chunk.content))
  } catch (error) {
    throw new IngestError(`向量化失败：${describeError(error)}`, 502)
  }

  return insertDocumentWithChunks({
    title: input.title,
    sourceType: input.sourceType,
    fileName: input.fileName && input.fileName.length > 0 ? input.fileName : null,
    charCount: input.text.length,
    chunks,
    vectors,
    // 只有示例数据脚本会传 idPrefix：固定 id 让 eval/cases.json 里的 goldChunkIds 长期有效
    documentId: options.idPrefix ? `${options.idPrefix}-doc` : undefined,
    chunkIds: options.idPrefix
      ? chunks.map((chunk) => `${options.idPrefix}-${chunk.index}`)
      : undefined,
  })
}
