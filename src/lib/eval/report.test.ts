import test from 'node:test'
import assert from 'node:assert/strict'
import type { RunSummary } from './summary'
import {
  describeVerdict,
  fmtJudgeScore,
  renderEvalReport,
  type EvalCaseRun,
  type EvalReportMeta,
} from './report'

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    totalCases: 1,
    completedCount: 1,
    missingCount: 0,
    partialCount: 0,
    incompleteCount: 0,
    answerAvg: 8,
    answerScoredCount: 1,
    faithfulnessAvg: 9,
    faithfulnessScoredCount: 1,
    hitRate: 1,
    hitCaseCount: 1,
    recallAvg: 1,
    recallCaseCount: 1,
    citationValidity: 1,
    citedCaseCount: 1,
    uncitedCaseCount: 0,
    verdict: 'passed',
    belowThreshold: [],
    ...overrides,
  }
}

const meta: EvalReportMeta = {
  generatedAt: '2026-12-21T13:00:00.000Z',
  casesPath: 'eval/cases.json',
  answerModel: 'glm-4-flash-250414',
  judgeModel: 'glm-5.3-flash',
  embeddingModel: 'embedding-3',
  topK: 5,
  answerPromptVersion: 'answer-v1',
  judgePromptVersion: 'judge-v1',
  thresholds: { hitRate: 0.7, answerAvg: 7, faithfulnessAvg: 8, citationValidity: 0.95 },
  missingGoldIds: [],
}

const run: EvalCaseRun = {
  case: {
    id: 'case-1',
    question: '默认端口是多少？',
    referenceAnswer: '4100。',
    goldChunkIds: ['c1'],
  },
  sources: [
    {
      n: 1,
      id: 'c1',
      documentId: 'd1',
      documentTitle: '部署指南',
      chunkIndex: 0,
      headingPath: '部署指南 > 端口',
      content: '服务默认端口是 4100。',
      score: 0.8,
    },
  ],
  answer: '默认端口是 4100 [1]。',
  answerFinishReason: 'stop',
  answerLatencyMs: 1200,
  answerUsage: { inputTokens: 300, outputTokens: 20 },
  retrieval: { goldCount: 1, hit: true, recall: 1 },
  citation: { citedCount: 1, validCitedCount: 1, invalidCitedCount: 0 },
  judge: {
    verdict: {
      answerScore: 9,
      answerReason: '正确',
      faithfulnessScore: 10,
      faithfulnessReason: '有资料依据',
      problems: [],
    },
    raw: '{"answerScore":9}',
    finishReason: 'stop',
    usage: { inputTokens: 200, outputTokens: 30 },
    latencyMs: 800,
  },
  error: null,
}

test('passing run 的结论和汇总', () => {
  const md = renderEvalReport({ meta, runs: [run], summary: summary() })
  assert.ok(md.includes('**通过**'))
  assert.ok(md.includes('| 回答正确性均分 | 8.00 / 10（1 条） |'))
  assert.ok(md.includes('| 引用有效率（micro） | 100.0%（1 条有引用，0 条未引用） |'))
  assert.ok(md.includes('> 默认端口是 4100 [1]。'))
  assert.ok(md.includes('- [1] 部署指南 › 端口 · `c1` · 相似度 0.800'))
  assert.ok(md.includes('- 回答正确性：9 / 10 — 正确'))
  assert.ok(md.includes('> 说明：judge 与作答模型同属一个厂商'))
})

test('未测出的分数显示 — 而不是 0，verdict 标为未完成', () => {
  const partialRun: EvalCaseRun = {
    ...run,
    citation: null,
    judge: {
      ...run.judge!,
      verdict: {
        answerScore: null,
        answerReason: null,
        faithfulnessScore: 8,
        faithfulnessReason: null,
        problems: ['answerScore 缺失或不是数字'],
      },
    },
    error: 'judge 解析不完整',
  }
  const s = summary({
    answerAvg: null,
    answerScoredCount: 0,
    faithfulnessAvg: 8,
    faithfulnessScoredCount: 1,
    partialCount: 1,
    incompleteCount: 1,
    verdict: 'incomplete',
    belowThreshold: [],
  })
  const md = renderEvalReport({ meta, runs: [partialRun], summary: s })
  assert.ok(md.includes('**未完成（1 条未测出）**'))
  assert.ok(md.includes('- 回答正确性：—（未测出）'))
  assert.ok(md.includes('- 忠实度：8 / 10'))
  assert.ok(md.includes('- 引用：—'))
  assert.ok(md.includes('- 错误：judge 解析不完整'))
  assert.ok(md.includes('- judge 解析问题：answerScore 缺失或不是数字'))
  assert.ok(md.includes('| 回答正确性均分 | —（0 条） |'))
})

test('below-threshold 和 empty 的结论文案', () => {
  assert.equal(
    describeVerdict(summary({ verdict: 'below-threshold', belowThreshold: ['hitRate', 'answerAvg'] })),
    '低于阈值（检索命中率、回答正确性均分）',
  )
  assert.equal(describeVerdict(summary({ verdict: 'empty' })), '空（没有用例）')
  assert.equal(fmtJudgeScore(null, null), '—（未测出）')
})

test('来源 headingPath 与文档标题相同时不重复显示', () => {
  const md = renderEvalReport({
    meta,
    runs: [
      {
        ...run,
        sources: [{ ...run.sources[0], headingPath: '部署指南' }],
      },
    ],
    summary: summary(),
  })
  assert.ok(md.includes('- [1] 部署指南 · `c1` · 相似度 0.800'))
  assert.equal(md.includes('部署指南 › 部署指南'), false)
})

test('缺失 gold 时输出警告列表', () => {
  const md = renderEvalReport({
    meta: { ...meta, missingGoldIds: ['gone-1', 'gone-2'] },
    runs: [run],
    summary: summary(),
  })
  assert.ok(md.includes('有 2 个 goldChunkIds 在当前知识库中找不到'))
  assert.ok(md.includes('- `gone-1`'))
  assert.ok(md.includes('- `gone-2`'))
})
