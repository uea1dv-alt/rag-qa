/**
 * 把 rag-qa 的候选回答导出成 agent-eval「外部输出评测」的导入 JSON。
 *
 * 用法：
 *   npm run export:agent-eval
 *   npm run export:agent-eval -- --cases eval/cases.json --label "基线 v1" --out eval/exports/baseline.json
 *
 * 做什么：读固定用例 → 每条走线上同一条检索 + 作答管线（prepareAnswer + generateAnswer）
 * → 把问题、参考答案、候选回答、检索到的上下文、token、耗时写成一份 JSON。
 *
 * 不做什么：不调 judge、不打分。判分交给 agent-eval（DeepSeek judge），
 * 这样「应用负责产出回答，评测平台负责判分」的边界是清楚的，也不会判两遍花钱。
 *
 * 任何一条检索/作答失败就整份不写 —— 少一条用例的导出文件看起来正常，
 * 但会让另一边的均分悄悄建立在残缺样本上。
 */
import 'dotenv/config'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  ANSWER_MODEL,
  ANSWER_PROMPT_VERSION,
  DEFAULT_TOP_K,
} from '../src/lib/config'
import { prisma } from '../src/lib/db'
import { describeError } from '../src/lib/errors'
import { buildAgentEvalExport, type AgentEvalExportInput } from '../src/lib/eval/agent-eval-export'
import { parseEvalCases } from '../src/lib/eval/cases'
import { generateAnswer, prepareAnswer } from '../src/lib/rag/answer'

/** 和 agent-eval 导入接口的 label 限制对齐：1–60 字 */
const MAX_LABEL_CHARS = 60

function stampFor(date: Date): string {
  return date.toISOString().slice(0, 16).replace('T', ' ')
}

function defaultLabel(now: Date): string {
  return `${ANSWER_PROMPT_VERSION} ${stampFor(now)} UTC`
}

function defaultOutPath(now: Date): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-')
  return path.join('eval', 'exports', `agent-eval-${stamp}.json`)
}

async function main() {
  const { values } = parseArgs({
    options: {
      cases: { type: 'string', default: 'eval/cases.json' },
      label: { type: 'string' },
      out: { type: 'string' },
    },
    allowPositionals: false,
  })

  if (!process.env.ZHIPU_API_KEY) {
    throw new Error('缺少 ZHIPU_API_KEY（先在 .env 里填上）')
  }

  const now = new Date()
  const label = (values.label ?? defaultLabel(now)).trim()
  if (label.length < 1 || label.length > MAX_LABEL_CHARS) {
    throw new Error(`label 需要 1–${MAX_LABEL_CHARS} 字，当前 ${label.length} 字`)
  }

  const casesPath = values.cases
  const casesRaw = await readFile(path.resolve(casesPath), 'utf8').catch((error) => {
    throw new Error(`读不到用例文件 ${casesPath}：${describeError(error)}`)
  })
  const cases = parseEvalCases(casesRaw, casesPath)

  const docCount = await prisma.document.count()
  if (docCount === 0) {
    throw new Error('知识库为空：先入库至少一篇文档再导出回答')
  }

  console.log(
    `[export] 用例 ${cases.length} 条 · 知识库 ${docCount} 篇 · 作答=${ANSWER_MODEL} · label=${label}`,
  )

  const exportedCases: AgentEvalExportInput['cases'] = []
  for (const [index, evalCase] of cases.entries()) {
    console.log(`[${index + 1}/${cases.length}] ${evalCase.id}：${evalCase.question}`)
    try {
      const prepared = await prepareAnswer(evalCase.question, DEFAULT_TOP_K)
      const answer = await generateAnswer(prepared.prompt)
      exportedCases.push({
        question: evalCase.question,
        reference: evalCase.referenceAnswer,
        answer: answer.text,
        sources: prepared.sources,
        inputTokens: answer.usage.inputTokens,
        outputTokens: answer.usage.outputTokens,
        latencyMs: answer.latencyMs,
      })
      console.log(
        `  回答 ${answer.text.length} 字 · 资料 ${prepared.sources.length} 段 · ${answer.latencyMs} ms`,
      )
    } catch (error) {
      throw new Error(`用例 ${evalCase.id} 检索/作答失败，未写出导出文件：${describeError(error)}`)
    }
  }

  const payload = buildAgentEvalExport({
    label,
    testedModel: ANSWER_MODEL,
    cases: exportedCases,
  })

  // 让配置超限在本地就报出来，而不是导入 agent-eval 时才被 400 拒绝
  if (payload.cases.some((c) => c.question.length > 2000 || c.reference.length > 4000)) {
    throw new Error('有用例超过 agent-eval 的导入长度限制（question 2000 / reference 4000 字）')
  }
  if (payload.cases.some((c) => c.answer.length > 12000 || (c.context?.length ?? 0) > 12000)) {
    throw new Error('有回答或上下文超过 agent-eval 的导入长度限制（各 12000 字）')
  }

  const outPath = path.resolve(values.out ?? defaultOutPath(now))
  await mkdir(path.dirname(outPath), { recursive: true })
  await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')

  console.log(`[export] 已写出 ${exportedCases.length} 条 → ${outPath}`)
  console.log('[export] 下一步：在 agent-eval 的 /evals 页面「导入外部输出」粘贴或选择这个文件')
}

main()
  .catch((error) => {
    console.error(`[export] 失败：${describeError(error)}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
