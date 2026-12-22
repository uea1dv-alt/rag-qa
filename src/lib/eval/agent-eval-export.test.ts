import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { RetrievedSource } from '../rag/sources'
import {
  buildAgentEvalExport,
  formatExportContext,
  type AgentEvalExportInput,
} from './agent-eval-export'

const source: RetrievedSource = {
  n: 1,
  id: 'chunk-1',
  documentId: 'doc-1',
  documentTitle: '部署说明',
  chunkIndex: 0,
  headingPath: '环境要求 > 依赖',
  content: '先运行 npm ci 再启动。',
  score: 0.87,
}

const baseInput: AgentEvalExportInput = {
  label: '基线 v1',
  testedModel: 'glm-4-flash-250414',
  cases: [
    {
      question: '怎么装依赖？',
      reference: '运行 npm ci',
      answer: '先运行 npm ci [1]',
      sources: [source],
      inputTokens: 123,
      outputTokens: 45,
      latencyMs: 900,
    },
  ],
}

describe('formatExportContext', () => {
  it('用和作答时一样的 <资料 n> 格式拼上下文', () => {
    const context = formatExportContext([source])
    assert.ok(context)
    assert.match(context!, /<资料 1>/)
    assert.match(context!, /来源：部署说明 › 环境要求 > 依赖/)
    assert.match(context!, /先运行 npm ci 再启动。/)
  })

  it('多条资料之间空行分隔', () => {
    const context = formatExportContext([source, { ...source, n: 2, id: 'chunk-2', content: '第二条' }])
    assert.match(context!, /<\/资料 1>\n\n<资料 2>/)
  })

  it('没有资料时返回 undefined，而不是空字符串', () => {
    assert.equal(formatExportContext([]), undefined)
  })
})

describe('buildAgentEvalExport', () => {
  it('产出 agent-eval 外部评测导入所需的 source / label / testedModel / cases', () => {
    const payload = buildAgentEvalExport(baseInput)
    assert.equal(payload.source, 'rag-qa')
    assert.equal(payload.label, '基线 v1')
    assert.equal(payload.testedModel, 'glm-4-flash-250414')
    assert.equal(payload.cases.length, 1)
    const c = payload.cases[0]
    assert.equal(c.question, '怎么装依赖？')
    assert.equal(c.reference, '运行 npm ci')
    assert.equal(c.answer, '先运行 npm ci [1]')
    assert.match(c.context!, /<资料 1>/)
    assert.equal(c.inputTokens, 123)
    assert.equal(c.outputTokens, 45)
    assert.equal(c.latencyMs, 900)
  })

  it('没有检索资料时省略 context 字段（而不是写空串）', () => {
    const payload = buildAgentEvalExport({
      ...baseInput,
      cases: [{ ...baseInput.cases[0], sources: [] }],
    })
    assert.equal('context' in payload.cases[0], false)
  })

  it('label 去掉首尾空白', () => {
    assert.equal(buildAgentEvalExport({ ...baseInput, label: '  基线 v1  ' }).label, '基线 v1')
  })

  it('不修改入参', () => {
    const input: AgentEvalExportInput = structuredClone(baseInput)
    buildAgentEvalExport(input)
    assert.deepEqual(input, baseInput)
  })
})
