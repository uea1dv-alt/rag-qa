import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { ZHIPU_API_BASE_URL } from '../config'

/**
 * 智谱 BigModel 的 chat 模型入口（OpenAI 兼容协议）。
 *
 * 这是全项目**唯一**读取 ZHIPU_API_KEY 来建 chat 客户端的地方；
 * embedding 是纯 fetch，在 rag/embeddings.ts 里自己读同一个变量。
 *
 * 为什么惰性初始化：Next.js 在 `next build` 阶段也会加载模块，
 * 那时没有 .env 里的运行时变量；模块顶层读 key 会让构建直接失败。
 */
let cached: ReturnType<typeof createOpenAICompatible> | null = null

export function getZhipuProvider() {
  const apiKey = process.env.ZHIPU_API_KEY
  if (!apiKey) {
    throw new Error('缺少 ZHIPU_API_KEY：请检查 .env（改完环境变量要重启 dev server）')
  }
  cached ??= createOpenAICompatible({
    name: 'zhipu',
    apiKey,
    baseURL: ZHIPU_API_BASE_URL,
  })
  return cached
}
