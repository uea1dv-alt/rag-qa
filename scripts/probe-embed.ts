/**
 * M0 探针：验证智谱 embedding 接口的真实契约。
 *
 * 为什么先探测再写代码：`dimensions: 1024`、批量数组、响应顺序这些
 * 都是「以为是这样」的参数 —— 对了没事，错了要么 400，要么静默截断。
 * 这个脚本只打印长度/前三个数/耗时，不打印 key。
 */
import 'dotenv/config'
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_ENDPOINT,
  EMBEDDING_MODEL,
} from '../src/lib/config'

async function main() {
  const apiKey = process.env.ZHIPU_API_KEY
  if (!apiKey) throw new Error('缺少 ZHIPU_API_KEY（先在 .env 里填上）')

  const startedAt = performance.now()
  const res = await fetch(EMBEDDING_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: ['测试向量化', '第二条输入，用来确认批量与 index 顺序'],
      dimensions: EMBEDDING_DIMENSIONS,
    }),
    signal: AbortSignal.timeout(30_000),
  })
  const elapsed = Math.round(performance.now() - startedAt)

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    console.error(`POST /embeddings -> ${res.status}（${elapsed}ms）`)
    console.error(body.slice(0, 800))
    process.exitCode = 1
    return
  }

  const json = (await res.json()) as {
    data?: Array<{ index: number; embedding: number[] }>
    usage?: { prompt_tokens?: number; total_tokens?: number }
    model?: string
  }
  const data = json.data ?? []
  console.log(`HTTP 200 · ${elapsed}ms · model=${json.model ?? '(未返回)'}`)
  console.log(`返回条数: ${data.length}（期望 2）`)
  console.log(`usage: ${JSON.stringify(json.usage ?? null)}`)
  for (const item of data) {
    console.log(
      `  index=${item.index} 向量长度=${item.embedding.length} 前三个数=${item.embedding.slice(0, 3).map((n) => n.toFixed(4)).join(', ')}`,
    )
  }

  const allExpectedLength = data.every((d) => d.embedding.length === EMBEDDING_DIMENSIONS)
  if (data.length !== 2 || !allExpectedLength) {
    console.error(
      `⚠️ 与假设不符：期望 2 条、每条 ${EMBEDDING_DIMENSIONS} 维。改代码之前先确认参数。`,
    )
    process.exitCode = 1
  } else {
    console.log('✅ 批量输入、维度与假设一致')
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
