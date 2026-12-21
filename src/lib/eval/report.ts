import type { RetrievedSource } from '../rag/sources'
import type { CitationStats, RetrievalMetrics } from './metrics'
import type { JudgeVerdict } from './parse-judge'
import type { RunSummary, Thresholds } from './summary'

/**
 * 把一次评测运行渲染成 Markdown 报告（纯函数）。
 *
 * 为什么报告单独成纯函数：和 CLI 的读写文件、调模型分开，测试可以直接断言
 * 「null 显示 — 而不是 0」「verdict 文案」「缺失 gold 警告」这些容易写错的地方。
 */

export interface EvalCase {
  id: string
  question: string
  referenceAnswer: string
  goldChunkIds: string[]
}

export interface EvalCaseRun {
  case: EvalCase
  sources: RetrievedSource[]
  answer: string | null
  answerFinishReason: string | null
  answerLatencyMs: number | null
  answerUsage: { inputTokens: number; outputTokens: number } | null
  retrieval: RetrievalMetrics
  citation: CitationStats | null
  judge: {
    verdict: JudgeVerdict
    raw: string
    latencyMs: number
    usage: { inputTokens: number; outputTokens: number }
    finishReason: string
  } | null
  error: string | null
}

export interface EvalReportMeta {
  generatedAt: string
  casesPath: string
  answerModel: string
  judgeModel: string
  embeddingModel: string
  topK: number
  answerPromptVersion: string
  judgePromptVersion: string
  thresholds: Thresholds
  /** 用例里标了 gold、但当前库里找不到的 chunk id（重灌/删文档会失效） */
  missingGoldIds: string[]
}

export interface EvalReportInput {
  meta: EvalReportMeta
  runs: EvalCaseRun[]
  summary: RunSummary
}

const METRIC_LABELS: Record<string, string> = {
  hitRate: '检索命中率',
  answerAvg: '回答正确性均分',
  faithfulnessAvg: '忠实度均分',
  citationValidity: '引用有效率',
}

export function describeVerdict(summary: RunSummary): string {
  switch (summary.verdict) {
    case 'passed':
      return '通过'
    case 'below-threshold':
      return `低于阈值（${summary.belowThreshold.map((name) => METRIC_LABELS[name] ?? name).join('、')}）`
    case 'incomplete':
      return `未完成（${summary.incompleteCount} 条未测出）`
    case 'empty':
      return '空（没有用例）'
  }
}

export function fmtPercent(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`
}

export function fmtNumber(value: number | null, digits = 2): string {
  return value === null ? '—' : value.toFixed(digits)
}

export function fmtHit(hit: boolean | null): string {
  return hit === null ? '未标 gold' : hit ? '是' : '否'
}

export function fmtJudgeScore(score: number | null, reason: string | null): string {
  if (score === null) return reason ? `—（未测出；理由：${reason}）` : '—（未测出）'
  return `${score} / 10${reason ? ` — ${reason}` : ''}`
}

function quote(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.length > 0 ? `> ${line}` : '>'))
    .join('\n')
}

/** documentTitle › 小节路径；headingPath 本身以 documentTitle 开头时去掉重复的部分 */
function sourceHeading(source: RetrievedSource): string {
  const prefix = `${source.documentTitle} > `
  const path = source.headingPath.startsWith(prefix)
    ? source.headingPath.slice(prefix.length)
    : source.headingPath
  if (!path || path === source.documentTitle) return source.documentTitle
  return `${source.documentTitle} › ${path}`
}

function renderRun(run: EvalCaseRun, index: number): string[] {
  const lines: string[] = []
  const verdict = run.judge?.verdict ?? null

  lines.push(`### ${index + 1}. ${run.case.id}`, '')
  lines.push('**问题**', '', quote(run.case.question), '')
  lines.push('**参考答案**', '', quote(run.case.referenceAnswer), '')
  lines.push('**生成回答**', '')
  if (run.answer === null) {
    lines.push('（未生成）', '')
  } else if (run.answer.trim().length === 0) {
    lines.push('（空回答）', '')
  } else {
    lines.push(quote(run.answer), '')
  }

  lines.push(
    `- 检索：gold ${run.retrieval.goldCount} 块 · 命中：${fmtHit(run.retrieval.hit)} · 召回：${fmtNumber(run.retrieval.recall, 4)}`,
  )
  lines.push(
    `- 引用：${
      run.citation
        ? `共 ${run.citation.citedCount} 个引用编号（有效 ${run.citation.validCitedCount}，越界 ${run.citation.invalidCitedCount}）`
        : '—'
    }`,
  )
  lines.push(
    `- 回答正确性：${fmtJudgeScore(verdict?.answerScore ?? null, verdict?.answerReason ?? null)}`,
  )
  lines.push(
    `- 忠实度：${fmtJudgeScore(verdict?.faithfulnessScore ?? null, verdict?.faithfulnessReason ?? null)}`,
  )
  lines.push(
    `- 作答：${
      run.answerUsage && run.answerLatencyMs !== null
        ? `输入 ${run.answerUsage.inputTokens} / 输出 ${run.answerUsage.outputTokens} tokens，耗时 ${run.answerLatencyMs} ms，finishReason=${run.answerFinishReason ?? '—'}`
        : '—'
    }`,
  )
  lines.push(
    `- judge：${
      run.judge
        ? `输入 ${run.judge.usage.inputTokens} / 输出 ${run.judge.usage.outputTokens} tokens，耗时 ${run.judge.latencyMs} ms，finishReason=${run.judge.finishReason}`
        : '未调用'
    }`,
  )
  if (run.error) lines.push(`- 错误：${run.error}`)
  if (verdict && verdict.problems.length > 0) {
    lines.push(`- judge 解析问题：${verdict.problems.join('；')}`)
  }
  lines.push('')

  lines.push('**检索到的来源**', '')
  if (run.sources.length === 0) {
    lines.push('（没有检索到来源）')
  } else {
    for (const source of run.sources) {
      lines.push(
        `- [${source.n}] ${sourceHeading(source)} · \`${source.id}\` · 相似度 ${source.score.toFixed(3)}`,
      )
    }
  }
  lines.push('')
  return lines
}

export function renderEvalReport({ meta, runs, summary }: EvalReportInput): string {
  const lines: string[] = []

  lines.push('# rag-qa 评测报告', '')
  lines.push(`- 生成时间：${meta.generatedAt}`)
  lines.push(`- 用例文件：\`${meta.casesPath}\``)
  lines.push(
    `- 模型：作答 \`${meta.answerModel}\` · judge \`${meta.judgeModel}\` · embedding \`${meta.embeddingModel}\``,
  )
  lines.push(
    `- 检索 topK：${meta.topK} · prompt 版本：\`${meta.answerPromptVersion}\` / \`${meta.judgePromptVersion}\``,
  )
  lines.push(
    `- 通过阈值：命中率 ≥ ${meta.thresholds.hitRate}，回答均分 ≥ ${meta.thresholds.answerAvg}，忠实度均分 ≥ ${meta.thresholds.faithfulnessAvg}，引用有效率 ≥ ${meta.thresholds.citationValidity}`,
  )
  lines.push('')
  lines.push(
    '> 说明：judge 与作答模型同属一个厂商，仍可能存在自偏好；temperature=0 只能减少波动不能消除；样本量小时不要把均值差当结论。',
  )
  lines.push('')

  lines.push('## 结论', '')
  lines.push(`**${describeVerdict(summary)}**`, '')
  if (meta.missingGoldIds.length > 0) {
    lines.push(
      `> ⚠️ 有 ${meta.missingGoldIds.length} 个 goldChunkIds 在当前知识库中找不到（文档可能被删除或重新入库，重灌会生成新的 chunk id），命中率/召回率可能偏低：`,
    )
    for (const id of meta.missingGoldIds) lines.push(`> - \`${id}\``)
    lines.push('')
  }

  lines.push('## 汇总', '')
  lines.push('| 指标 | 值 |')
  lines.push('| --- | ---: |')
  lines.push(`| 用例数 | ${summary.totalCases} |`)
  lines.push(`| 已完成 | ${summary.completedCount} |`)
  lines.push(
    `| 未测出（缺失 ${summary.missingCount} + 分数不全 ${summary.partialCount}） | ${summary.incompleteCount} |`,
  )
  lines.push(
    `| 检索命中率 hit@k | ${fmtPercent(summary.hitRate)}（${summary.hitCaseCount} 条标了 gold） |`,
  )
  lines.push(
    `| 平均召回率 recall@k | ${fmtNumber(summary.recallAvg, 4)}（${summary.recallCaseCount} 条） |`,
  )
  lines.push(
    `| 回答正确性均分 | ${
      summary.answerAvg === null ? '—' : `${summary.answerAvg.toFixed(2)} / 10`
    }（${summary.answerScoredCount} 条） |`,
  )
  lines.push(
    `| 忠实度均分 | ${
      summary.faithfulnessAvg === null ? '—' : `${summary.faithfulnessAvg.toFixed(2)} / 10`
    }（${summary.faithfulnessScoredCount} 条） |`,
  )
  lines.push(
    `| 引用有效率（micro） | ${fmtPercent(summary.citationValidity)}（${summary.citedCaseCount} 条有引用，${summary.uncitedCaseCount} 条未引用） |`,
  )
  lines.push('')

  lines.push('## 逐条结果', '')
  if (runs.length === 0) {
    lines.push('（没有用例）', '')
  } else {
    runs.forEach((run, index) => {
      lines.push(...renderRun(run, index))
    })
  }

  return lines.join('\n') + '\n'
}
