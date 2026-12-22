import { formatMaterial } from '../rag/prompt'
import type { RetrievedSource } from '../rag/sources'

/**
 * rag-qa 候选回答 → agent-eval「外部输出评测」导入格式。
 *
 * 只做数据整形，不调模型：候选回答由调用方（export CLI）走线上同一套
 * prepareAnswer + generateAnswer 得到。判分留给 agent-eval 的 judge。
 */

export interface AgentEvalExportCase {
  question: string
  reference: string
  answer: string
  /** 和 agent-eval 导入接口的可选字段一致：检索资料为空时不写这个 key */
  context?: string
  inputTokens: number
  outputTokens: number
  latencyMs: number
}

export interface AgentEvalExportFile {
  source: 'rag-qa'
  label: string
  testedModel: string
  cases: AgentEvalExportCase[]
}

export interface AgentEvalExportInput {
  label: string
  testedModel: string
  cases: {
    question: string
    reference: string
    answer: string
    sources: RetrievedSource[]
    inputTokens: number
    outputTokens: number
    latencyMs: number
  }[]
}

/** 用作答时同一套 <资料 n> 格式拼成纯文本上下文，judge 能直接对照 */
export function formatExportContext(sources: RetrievedSource[]): string | undefined {
  if (sources.length === 0) return undefined
  return sources.map(formatMaterial).join('\n\n')
}

export function buildAgentEvalExport(input: AgentEvalExportInput): AgentEvalExportFile {
  return {
    source: 'rag-qa',
    label: input.label.trim(),
    testedModel: input.testedModel,
    cases: input.cases.map((item) => {
      const context = formatExportContext(item.sources)
      return {
        question: item.question,
        reference: item.reference,
        answer: item.answer,
        ...(context ? { context } : {}),
        inputTokens: item.inputTokens,
        outputTokens: item.outputTokens,
        latencyMs: item.latencyMs,
      }
    }),
  }
}
