import { VERDICT_THRESHOLDS } from '../config'

/**
 * 一次评测运行的汇总（纯函数）。
 *
 * 核心规则（沿用 agent-eval 的「null ≠ 0」）：
 * - 只对**非 null** 的值求平均。0 分是有效测量，必须参与平均；
 *   null 表示没测出来（模型失败 / judge 解析失败），不参与，但会让整个 run 记为不完整。
 * - 没有标 gold 的用例，hit / recall 是 null，不拉低命中率。
 * - 引用有效性用 micro-average（总有效引用数 / 总引用数），不是每条先算比例再平均，
 *   否则只引了 1 条和引了 10 条的用例权重一样。
 */

export interface SummaryResultInput {
  caseId: string
  answerScore: number | null
  faithfulnessScore: number | null
  retrievalHit: boolean | null
  retrievalRecall: number | null
  citedCount: number | null
  validCitedCount: number | null
  error?: string | null
}

export interface Thresholds {
  hitRate: number
  answerAvg: number
  faithfulnessAvg: number
  citationValidity: number
}

export type RunVerdict = 'empty' | 'incomplete' | 'below-threshold' | 'passed'

export interface RunSummary {
  totalCases: number
  /** 已有结果行的用例数 */
  completedCount: number
  /** 还没有结果行的用例数 */
  missingCount: number
  /** 有结果行但 answerScore 或 faithfulnessScore 缺失的用例数 */
  partialCount: number
  /** 未测出总数 = missingCount + partialCount；> 0 时判定为 incomplete */
  incompleteCount: number

  answerAvg: number | null
  answerScoredCount: number
  faithfulnessAvg: number | null
  faithfulnessScoredCount: number

  hitRate: number | null
  hitCaseCount: number
  recallAvg: number | null
  recallCaseCount: number

  /** 总有效引用 / 总引用；没有任何引用时 null */
  citationValidity: number | null
  citedCaseCount: number
  /** 已完成但没有引用任何来源的用例数 */
  uncitedCaseCount: number

  verdict: RunVerdict
  /** 低于阈值的指标名（verdict = below-threshold 时非空） */
  belowThreshold: string[]
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function summarizeRun(
  caseIds: readonly string[],
  results: readonly SummaryResultInput[],
  thresholds: Thresholds = VERDICT_THRESHOLDS,
): RunSummary {
  const uniqueCaseIds = Array.from(new Set(caseIds))
  const resultByCase = new Map<string, SummaryResultInput>()
  for (const result of results) resultByCase.set(result.caseId, result)

  let completedCount = 0
  let missingCount = 0
  let partialCount = 0

  const answerScores: number[] = []
  const faithfulnessScores: number[] = []
  const hitValues: boolean[] = []
  const recallValues: number[] = []
  let totalCited = 0
  let totalValidCited = 0
  let citedCaseCount = 0
  let uncitedCaseCount = 0

  for (const caseId of uniqueCaseIds) {
    const result = resultByCase.get(caseId)
    if (!result) {
      missingCount++
      continue
    }
    completedCount++

    if (result.answerScore === null || result.faithfulnessScore === null) {
      partialCount++
    }

    if (result.answerScore !== null) answerScores.push(result.answerScore)
    if (result.faithfulnessScore !== null) faithfulnessScores.push(result.faithfulnessScore)
    if (result.retrievalHit !== null) hitValues.push(result.retrievalHit)
    if (result.retrievalRecall !== null) recallValues.push(result.retrievalRecall)

    if (result.citedCount !== null) {
      if (result.citedCount === 0) {
        uncitedCaseCount++
      } else {
        citedCaseCount++
        totalCited += result.citedCount
        totalValidCited += result.validCitedCount ?? 0
      }
    }
  }

  const totalCases = uniqueCaseIds.length
  const incompleteCount = missingCount + partialCount

  const answerAvg = mean(answerScores)
  const faithfulnessAvg = mean(faithfulnessScores)
  const hitRate = hitValues.length > 0 ? hitValues.filter(Boolean).length / hitValues.length : null
  const recallAvg = mean(recallValues)
  const citationValidity = citedCaseCount > 0 ? totalValidCited / totalCited : null

  const belowThreshold: string[] = []
  let verdict: RunVerdict

  if (totalCases === 0) {
    verdict = 'empty'
  } else if (incompleteCount > 0) {
    verdict = 'incomplete'
  } else {
    if (hitRate !== null && hitRate < thresholds.hitRate) belowThreshold.push('hitRate')
    if (answerAvg !== null && answerAvg < thresholds.answerAvg) belowThreshold.push('answerAvg')
    if (faithfulnessAvg !== null && faithfulnessAvg < thresholds.faithfulnessAvg) {
      belowThreshold.push('faithfulnessAvg')
    }
    if (citationValidity !== null && citationValidity < thresholds.citationValidity) {
      belowThreshold.push('citationValidity')
    }
    verdict = belowThreshold.length > 0 ? 'below-threshold' : 'passed'
  }

  return {
    totalCases,
    completedCount,
    missingCount,
    partialCount,
    incompleteCount,
    answerAvg,
    answerScoredCount: answerScores.length,
    faithfulnessAvg,
    faithfulnessScoredCount: faithfulnessScores.length,
    hitRate,
    hitCaseCount: hitValues.length,
    recallAvg,
    recallCaseCount: recallValues.length,
    citationValidity,
    citedCaseCount,
    uncitedCaseCount,
    verdict,
    belowThreshold,
  }
}
