import { generateText, streamText } from 'ai'
import {
  ANSWER_MAX_OUTPUT_TOKENS,
  ANSWER_MODEL,
  ANSWER_TEMPERATURE,
  DEFAULT_TOP_K,
} from '../config'
import { getZhipuProvider } from '../providers/zhipu'
import { buildAnswerPrompt, type AnswerPrompt } from './prompt'
import { retrieveForQuestion } from './retrieval'
import type { RetrievedSource } from './sources'

/**
 * 回答管线：chat 路由和评测 CLI 共用这里的检索、prompt 和生成参数，
 * 保证「线上回答」和「离线打分」测的是同一个东西。
 */

export const EMPTY_KB_ANSWER =
  '知识库里还没有文档，暂时无法回答。请先到「文档库」添加文档后再提问。'

export interface PreparedAnswer {
  question: string
  sources: RetrievedSource[]
  prompt: AnswerPrompt
}

export async function prepareAnswer(
  question: string,
  topK: number = DEFAULT_TOP_K,
): Promise<PreparedAnswer> {
  const sources = await retrieveForQuestion(question, topK)
  return { question, sources, prompt: buildAnswerPrompt(question, sources) }
}

/** 流式作答（/api/chat 用）；abortSignal 接客户端断开，断开后停止上游生成 */
export function startAnswerStream(prompt: AnswerPrompt, abortSignal?: AbortSignal) {
  return streamText({
    model: getZhipuProvider()(ANSWER_MODEL),
    system: prompt.system,
    prompt: prompt.prompt,
    temperature: ANSWER_TEMPERATURE,
    maxOutputTokens: ANSWER_MAX_OUTPUT_TOKENS,
    abortSignal,
  })
}

export interface GeneratedAnswer {
  text: string
  finishReason: string
  usage: { inputTokens: number; outputTokens: number }
  latencyMs: number
}

/** 一次性作答（评测 CLI 用）：prompt 与参数和流式版完全一致 */
export async function generateAnswer(prompt: AnswerPrompt): Promise<GeneratedAnswer> {
  const startedAt = performance.now()
  const result = await generateText({
    model: getZhipuProvider()(ANSWER_MODEL),
    system: prompt.system,
    prompt: prompt.prompt,
    temperature: ANSWER_TEMPERATURE,
    maxOutputTokens: ANSWER_MAX_OUTPUT_TOKENS,
  })
  return {
    text: result.text,
    finishReason: result.finishReason,
    usage: {
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
    },
    latencyMs: Math.round(performance.now() - startedAt),
  }
}
