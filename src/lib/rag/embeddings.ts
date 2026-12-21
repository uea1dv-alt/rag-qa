import {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_ENDPOINT,
  EMBEDDING_MAX_ATTEMPTS,
  EMBEDDING_MODEL,
  EMBEDDING_TIMEOUT_MS,
} from '../config'
import { describeError } from '../errors'
import { assertEmbedding } from './vector'

/**
 * 智谱 embedding 客户端（纯 fetch，不依赖额外 SDK）。
 *
 * 实测契约（scripts/probe-embed.ts）：POST /embeddings，body
 *   { model: 'embedding-3', input: string[], dimensions: 1024 }
 * 返回 data: [{ index, embedding }]，每条 1024 维。
 *
 * 为什么按批顺序发、不并发：单批最多 8 条，文档上限 120 块 = 15 次请求；
 * 顺序发足够快，也不会触发并发限流。失败重试只针对网络错误 / 超时 / 429 / 5xx，
 * 4xx 一律不重试（key 错了重试只会多报几次错）。
 */

class EmbeddingRequestError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message)
  }
}

/** 解析并校验单批响应：数量一致、index 完整不重复、按 index 还原输入顺序、每条 1024 维 */
export function parseEmbeddingResponse(body: unknown, expectedCount: number): number[][] {
  const data = (body as { data?: unknown } | null)?.data
  if (!Array.isArray(data)) throw new Error('embedding 响应缺少 data 数组')
  if (data.length !== expectedCount) {
    throw new Error(`embedding 返回条数不符：期望 ${expectedCount}，实际 ${data.length}`)
  }

  const byIndex = new Map<number, number[]>()
  for (const item of data) {
    if (!item || typeof item !== 'object') throw new Error('embedding 响应里有非法条目')
    const { index, embedding } = item as { index?: unknown; embedding?: unknown }
    if (
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= expectedCount
    ) {
      throw new Error(`embedding 返回了非法 index：${String(index)}`)
    }
    if (byIndex.has(index)) throw new Error(`embedding 返回了重复的 index：${index}`)
    byIndex.set(index, assertEmbedding(embedding))
  }

  const vectors: number[][] = []
  for (let i = 0; i < expectedCount; i++) {
    const vector = byIndex.get(i)
    if (!vector) throw new Error(`embedding 响应缺少 index=${i}`)
    vectors.push(vector)
  }
  return vectors
}

function extractErrorMessage(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: unknown }; message?: unknown }
    const message = parsed.error?.message ?? parsed.message
    if (typeof message === 'string' && message.length > 0) return message.slice(0, 300)
  } catch {
    // 不是 JSON，退回截断的原文
  }
  return text.slice(0, 300)
}

async function requestBatch(batch: string[], apiKey: string): Promise<number[][]> {
  let res: Response
  try {
    res = await fetch(EMBEDDING_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: batch,
        dimensions: EMBEDDING_DIMENSIONS,
      }),
      signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
    })
  } catch (error) {
    throw new EmbeddingRequestError(`embedding 请求失败：${describeError(error)}`, true)
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const detail = extractErrorMessage(text)
    const retryable = res.status === 429 || res.status >= 500
    throw new EmbeddingRequestError(
      `embedding 服务返回 ${res.status}${detail ? `：${detail}` : ''}`,
      retryable,
    )
  }

  let body: unknown
  try {
    body = await res.json()
  } catch (error) {
    throw new EmbeddingRequestError(`读取 embedding 响应失败：${describeError(error)}`, true)
  }

  try {
    return parseEmbeddingResponse(body, batch.length)
  } catch (error) {
    // 响应格式/维度不对，重试也大概率一样，直接失败，不白花钱
    throw new EmbeddingRequestError(describeError(error), false)
  }
}

async function requestBatchWithRetry(batch: string[], apiKey: string): Promise<number[][]> {
  let lastError: unknown
  for (let attempt = 1; attempt <= EMBEDDING_MAX_ATTEMPTS; attempt++) {
    try {
      return await requestBatch(batch, apiKey)
    } catch (error) {
      lastError = error
      const retryable = error instanceof EmbeddingRequestError && error.retryable
      if (!retryable || attempt === EMBEDDING_MAX_ATTEMPTS) break
      const delayMs = 500 * 3 ** (attempt - 1) + Math.floor(Math.random() * 250)
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
  throw lastError instanceof Error ? lastError : new Error(describeError(lastError))
}

/**
 * 把一组文本转成向量，返回顺序与输入严格一一对应。
 * 任何一批最终失败都会抛异常 —— 调用方据此放弃整篇入库（不留半篇）。
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const apiKey = process.env.ZHIPU_API_KEY
  if (!apiKey) {
    throw new Error('缺少 ZHIPU_API_KEY：请检查 .env（改完环境变量要重启 dev server）')
  }
  if (texts.length === 0) return []
  for (const [i, text] of texts.entries()) {
    if (typeof text !== 'string' || text.length === 0) {
      throw new Error(`第 ${i} 条待向量化文本为空`)
    }
  }

  const vectors: number[][] = []
  for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE)
    vectors.push(...(await requestBatchWithRetry(batch, apiKey)))
  }
  return vectors
}
