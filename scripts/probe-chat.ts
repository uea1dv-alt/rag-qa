/**
 * M0 探针：验证智谱 OpenAI 兼容 chat 接口能流式调用（默认验作答模型）。
 * 可选参数：npm run probe:chat -- glm-5.3-flash（验证 judge 模型，需要账户有余额）。
 * 只打印正文增量和 usage，不打印 key。
 */
import 'dotenv/config'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { streamText } from 'ai'
import { ANSWER_MODEL, ZHIPU_API_BASE_URL } from '../src/lib/config'

async function main() {
  const apiKey = process.env.ZHIPU_API_KEY
  if (!apiKey) throw new Error('缺少 ZHIPU_API_KEY（先在 .env 里填上）')

  const modelId = process.argv[2] ?? ANSWER_MODEL
  const zhipu = createOpenAICompatible({
    name: 'zhipu',
    apiKey,
    baseURL: ZHIPU_API_BASE_URL,
  })
  const startedAt = performance.now()

  const result = streamText({
    model: zhipu(modelId),
    system: '你是一个简洁的中文助手。',
    prompt: '用一句话说明什么是 RAG。',
    temperature: 0.2,
    maxOutputTokens: 200,
  })

  let chars = 0
  let chunks = 0
  // AI SDK 7：result.stream 是事件流，正文增量在 part.text（不是 part.delta）
  for await (const part of result.stream) {
    if (part.type === 'text-delta') {
      chunks += 1
      chars += part.text.length
      process.stdout.write(part.text)
    } else if (part.type === 'error') {
      throw new Error('流内错误: ' + String(part.error))
    }
  }
  process.stdout.write('\n')

  const usage = await result.totalUsage
  console.log(
    `\n[probe] model=${modelId} delta块数=${chunks} 字符数=${chars} 耗时=${Math.round(performance.now() - startedAt)}ms`,
  )
  console.log(
    `[probe] usage: input=${usage.inputTokens ?? '?'} output=${usage.outputTokens ?? '?'} total=${usage.totalTokens ?? '?'}`,
  )
  console.log(`[probe] finishReason=${await result.finishReason}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
