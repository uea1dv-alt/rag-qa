/**
 * 固定评测用例文件的解析与校验。
 *
 * 单独抽出来是因为现在有两处要读同一份格式：eval CLI（自己判分）和
 * export-agent-eval CLI（把候选回答导给 agent-eval 判分）。两边格式若漂了，
 * 导出的 JSON 会被 agent-eval 拒绝，而且是在花钱跑完回答之后才发现。
 */
import { z } from 'zod'
import { MAX_EVAL_CASES_PER_RUN, MAX_QUESTION_CHARS } from '../config'
import { describeError } from '../errors'
import type { EvalCase } from './report'

const caseSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'id 不能为空')
    .max(80, 'id 最多 80 字')
    .optional(),
  question: z
    .string()
    .trim()
    .min(1, 'question 不能为空')
    .max(MAX_QUESTION_CHARS, `question 最多 ${MAX_QUESTION_CHARS} 字`),
  referenceAnswer: z
    .string()
    .trim()
    .min(1, 'referenceAnswer 不能为空')
    .max(4000, 'referenceAnswer 最多 4000 字'),
  goldChunkIds: z.array(z.string().trim().min(1)).max(20, 'goldChunkIds 最多 20 个').optional(),
})

const casesSchema = z
  .array(caseSchema)
  .min(1, '至少需要 1 条用例')
  .max(MAX_EVAL_CASES_PER_RUN, `一次最多 ${MAX_EVAL_CASES_PER_RUN} 条用例`)

export function parseEvalCases(raw: string, label: string): EvalCase[] {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (error) {
    throw new Error(`用例文件不是合法 JSON（${label}）：${describeError(error)}`)
  }
  const parsed = casesSchema.safeParse(json)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const where = issue && issue.path.length > 0 ? issue.path.join('.') : '根'
    throw new Error(`用例文件不合法（${where}）：${issue?.message ?? '格式错误'}`)
  }
  const seen = new Set<string>()
  return parsed.data.map((item, index) => {
    const id = item.id ?? `case-${index + 1}`
    if (seen.has(id)) throw new Error(`用例 id 重复：${id}`)
    seen.add(id)
    return {
      id,
      question: item.question,
      referenceAnswer: item.referenceAnswer,
      goldChunkIds: Array.from(new Set(item.goldChunkIds ?? [])),
    }
  })
}
