import { generateText } from 'ai'
import {
  JUDGE_MAX_OUTPUT_TOKENS,
  JUDGE_MODEL,
  JUDGE_TEMPERATURE,
  ANSWER_MODEL,
} from '../config'
import { getZhipuProvider } from '../providers/zhipu'
import { formatMaterial } from '../rag/prompt'
import type { RetrievedSource } from '../rag/sources'
import { parseJudgeVerdict, type JudgeVerdict } from './parse-judge'

/**
 * LLM-as-judge：用另一个模型给「回答」打两个分。
 *
 * - answerScore：对照参考答案，回答是否正确、完整
 * - faithfulnessScore：回答是否只依据检索到的资料（资料不足时如实拒答可给满分）
 *
 * 引用编号是否合法不交给 judge —— 那是确定性规则，用 computeCitationStats 算。
 * judge 模型必须与作答模型不同（配置里写死两个模型名），降低同模型自评偏好。
 */

export interface JudgeInput {
  question: string
  referenceAnswer: string
  answer: string
  sources: RetrievedSource[]
}

export interface JudgePrompt {
  system: string
  prompt: string
}

export const JUDGE_SYSTEM_PROMPT = [
  '你是一个严格的 RAG 回答评审。你会看到问题、参考答案、检索到的资料和待评回答。',
  '只输出一个 JSON 对象，不要输出任何解释、Markdown 围栏或额外文字。格式：',
  '{"answerScore": 0 到 10 的整数, "answerReason": "中文简短理由", "faithfulnessScore": 0 到 10 的整数, "faithfulnessReason": "中文简短理由"}',
  '',
  '评分标准：',
  '- answerScore（对照参考答案）：事实正确、覆盖参考答案的要点、直接回答问题给高分；事实错误、遗漏关键要点、答非所问给低分。忽略措辞、长度、格式差异。',
  '- faithfulnessScore（对照检索资料）：回答里的每条事实性陈述都能在资料中找到依据给高分；资料不足时如实说明「根据现有资料无法回答」且不编造给 10 分；出现资料里没有的内容、编造或与资料矛盾给低分。',
  '- 两个分数都必须是 0 到 10 的整数（0、1、……、10）。',
  '- 理由用中文，一句话说明扣分点或得分点。',
].join('\n')

export function buildJudgePrompt(input: JudgeInput): JudgePrompt {
  const materials =
    input.sources.length > 0
      ? input.sources.map(formatMaterial).join('\n\n')
      : '（没有检索到资料）'
  const prompt = [
    '<问题>',
    input.question,
    '</问题>',
    '',
    '<参考答案>',
    input.referenceAnswer,
    '</参考答案>',
    '',
    '<检索资料>',
    materials,
    '</检索资料>',
    '',
    '<待评回答>',
    input.answer.trim().length > 0 ? input.answer : '（模型没有生成任何内容）',
    '</待评回答>',
    '',
    '请输出 JSON。',
  ].join('\n')
  return { system: JUDGE_SYSTEM_PROMPT, prompt }
}

export interface JudgeResult {
  verdict: JudgeVerdict
  /** judge 的原始输出，便于排查解析问题（不进前端） */
  raw: string
  finishReason: string
  usage: { inputTokens: number; outputTokens: number }
  latencyMs: number
}

function assertDistinctModels(answerModel: string, judgeModel: string): void {
  if (answerModel === judgeModel) {
    throw new Error('JUDGE_MODEL 不能与 ANSWER_MODEL 相同，避免同模型自评')
  }
}

export async function judgeAnswer(input: JudgeInput): Promise<JudgeResult> {
  assertDistinctModels(ANSWER_MODEL, JUDGE_MODEL)
  const { system, prompt } = buildJudgePrompt(input)
  const startedAt = performance.now()
  const result = await generateText({
    model: getZhipuProvider()(JUDGE_MODEL),
    system,
    prompt,
    temperature: JUDGE_TEMPERATURE,
    maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
  })
  return {
    verdict: parseJudgeVerdict(result.text),
    raw: result.text,
    finishReason: result.finishReason,
    usage: {
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
    },
    latencyMs: Math.round(performance.now() - startedAt),
  }
}
