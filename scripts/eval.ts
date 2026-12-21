/**
 * 轻量评测 CLI：读固定用例 JSON → 逐条走线上同一条检索/作答/Judge 管线 → 输出 Markdown 报告。
 *
 * 用法：
 *   npm run eval                                （默认读 eval/cases.json，报告写到 eval/reports/eval-<时间>.md）
 *   npm run eval -- --cases path/to/cases.json --out path/to/report.md
 *
 * 设计取舍（为什么不入库）：
 * - 没有 EvalRun / EvalResult 表，也没有评测页；一次评测就是一次脚本运行 + 一个 Markdown 文件
 * - 绝不因为某条用例失败就中断整轮：单条失败记进 error，汇总会把它算作「未测出」，
 *   报告里显示 — 而不是 0（0 分是有效测量，失败不是）
 * - 退出码：通过（passed）= 0，其余（低于阈值 / 未完成 / 空）= 1，方便以后接 CI gate
 */
import 'dotenv/config'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import {
  ANSWER_MODEL,
  ANSWER_PROMPT_VERSION,
  DEFAULT_TOP_K,
  EMBEDDING_MODEL,
  JUDGE_MODEL,
  JUDGE_PROMPT_VERSION,
  MAX_EVAL_CASES_PER_RUN,
  MAX_QUESTION_CHARS,
  VERDICT_THRESHOLDS,
} from '../src/lib/config'
import { prisma } from '../src/lib/db'
import { describeError } from '../src/lib/errors'
import { judgeAnswer, type JudgeResult } from '../src/lib/eval/judge'
import {
  computeCitationStats,
  computeRetrievalMetrics,
  type RetrievalMetrics,
} from '../src/lib/eval/metrics'
import {
  describeVerdict,
  renderEvalReport,
  type EvalCase,
  type EvalCaseRun,
} from '../src/lib/eval/report'
import { summarizeRun, type SummaryResultInput } from '../src/lib/eval/summary'
import { generateAnswer, prepareAnswer, type GeneratedAnswer } from '../src/lib/rag/answer'
import type { AnswerPrompt } from '../src/lib/rag/prompt'
import type { RetrievedSource } from '../src/lib/rag/sources'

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

function parseCases(raw: string, label: string): EvalCase[] {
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

async function runCase(evalCase: EvalCase, topK: number): Promise<EvalCaseRun> {
  const failedRetrieval: RetrievalMetrics = {
    goldCount: new Set(evalCase.goldChunkIds).size,
    hit: null,
    recall: null,
  }
  const base: EvalCaseRun = {
    case: evalCase,
    sources: [],
    answer: null,
    answerFinishReason: null,
    answerLatencyMs: null,
    answerUsage: null,
    retrieval: failedRetrieval,
    citation: null,
    judge: null,
    error: null,
  }

  let sources: RetrievedSource[]
  let prompt: AnswerPrompt
  try {
    const prepared = await prepareAnswer(evalCase.question, topK)
    sources = prepared.sources
    prompt = prepared.prompt
  } catch (error) {
    return { ...base, error: `检索失败：${describeError(error)}` }
  }

  const retrieval = computeRetrievalMetrics(
    evalCase.goldChunkIds,
    sources.map((source) => source.id),
  )

  let answer: GeneratedAnswer
  try {
    answer = await generateAnswer(prompt)
  } catch (error) {
    return { ...base, sources, retrieval, error: `作答失败：${describeError(error)}` }
  }

  const citation = computeCitationStats(answer.text, sources.length)

  let judge: JudgeResult | null = null
  let judgeError: string | null = null
  try {
    judge = await judgeAnswer({
      question: evalCase.question,
      referenceAnswer: evalCase.referenceAnswer,
      answer: answer.text,
      sources,
    })
  } catch (error) {
    judgeError = `judge 失败：${describeError(error)}`
  }

  return {
    case: evalCase,
    sources,
    answer: answer.text,
    answerFinishReason: answer.finishReason,
    answerLatencyMs: answer.latencyMs,
    answerUsage: answer.usage,
    retrieval,
    citation,
    judge: judge
      ? {
          verdict: judge.verdict,
          raw: judge.raw,
          latencyMs: judge.latencyMs,
          usage: judge.usage,
          finishReason: judge.finishReason,
        }
      : null,
    error: judgeError,
  }
}

function defaultOutPath(now: Date): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-')
  return path.join('eval', 'reports', `eval-${stamp}.md`)
}

async function main() {
  const { values } = parseArgs({
    options: {
      cases: { type: 'string', default: 'eval/cases.json' },
      out: { type: 'string' },
    },
    allowPositionals: false,
  })

  if (!process.env.ZHIPU_API_KEY) {
    throw new Error('缺少 ZHIPU_API_KEY（先在 .env 里填上）')
  }

  const casesPath = values.cases
  const casesRaw = await readFile(path.resolve(casesPath), 'utf8').catch((error) => {
    throw new Error(`读不到用例文件 ${casesPath}：${describeError(error)}`)
  })
  const cases = parseCases(casesRaw, casesPath)

  const docCount = await prisma.document.count()
  if (docCount === 0) {
    throw new Error('知识库为空：先入库至少一篇文档再跑评测')
  }

  // goldChunkIds 失效检查：重灌文档会生成新的 chunk id，旧 gold 会全部对不上
  const allGoldIds = Array.from(new Set(cases.flatMap((item) => item.goldChunkIds)))
  const foundGoldIds = new Set(
    allGoldIds.length > 0
      ? (
          await prisma.chunk.findMany({
            where: { id: { in: allGoldIds } },
            select: { id: true },
          })
        ).map((row) => row.id)
      : [],
  )
  const missingGoldIds = allGoldIds.filter((id) => !foundGoldIds.has(id))

  const topK = DEFAULT_TOP_K
  const now = new Date()
  const outPath = path.resolve(values.out ?? defaultOutPath(now))

  console.log(
    `[eval] 用例 ${cases.length} 条 · 知识库 ${docCount} 篇 · 作答=${ANSWER_MODEL} judge=${JUDGE_MODEL} topK=${topK}`,
  )
  if (missingGoldIds.length > 0) {
    console.warn(
      `[eval] 警告：${missingGoldIds.length} 个 goldChunkIds 在当前知识库中找不到（文档可能被重新入库过）：${missingGoldIds.join(', ')}`,
    )
  }

  const runs: EvalCaseRun[] = []
  for (const [index, evalCase] of cases.entries()) {
    console.log(`[${index + 1}/${cases.length}] ${evalCase.id}：${evalCase.question}`)
    const run = await runCase(evalCase, topK)
    runs.push(run)
    const scoreText = run.judge
      ? `回答分=${run.judge.verdict.answerScore ?? '—'} 忠实度=${run.judge.verdict.faithfulnessScore ?? '—'}`
      : 'judge=未出分'
    const errorText = run.error ? ` · ${run.error}` : ''
    console.log(`  ${scoreText}${errorText}`)
  }

  const summaryInputs: SummaryResultInput[] = runs.map((run) => ({
    caseId: run.case.id,
    answerScore: run.judge?.verdict.answerScore ?? null,
    faithfulnessScore: run.judge?.verdict.faithfulnessScore ?? null,
    retrievalHit: run.retrieval.hit,
    retrievalRecall: run.retrieval.recall,
    citedCount: run.citation?.citedCount ?? null,
    validCitedCount: run.citation?.validCitedCount ?? null,
    error: run.error,
  }))
  const summary = summarizeRun(
    cases.map((item) => item.id),
    summaryInputs,
    VERDICT_THRESHOLDS,
  )

  const report = renderEvalReport({
    meta: {
      generatedAt: now.toISOString(),
      casesPath,
      answerModel: ANSWER_MODEL,
      judgeModel: JUDGE_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      topK,
      answerPromptVersion: ANSWER_PROMPT_VERSION,
      judgePromptVersion: JUDGE_PROMPT_VERSION,
      thresholds: VERDICT_THRESHOLDS,
      missingGoldIds,
    },
    runs,
    summary,
  })

  await mkdir(path.dirname(outPath), { recursive: true })
  await writeFile(outPath, report, 'utf8')

  console.log(`[eval] 结论：${describeVerdict(summary)}`)
  console.log(`[eval] 报告已写入 ${outPath}`)
  process.exitCode = summary.verdict === 'passed' ? 0 : 1
}

main()
  .catch((error) => {
    console.error(`[eval] 失败：${describeError(error)}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
