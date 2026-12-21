import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAnswerPrompt, formatMaterial } from './prompt'
import type { RetrievedSource } from './sources'

function source(n: number, overrides: Partial<RetrievedSource> = {}): RetrievedSource {
  return {
    n,
    id: `c${n}`,
    documentId: 'd1',
    documentTitle: '部署指南',
    chunkIndex: n - 1,
    headingPath: '',
    content: `第 ${n} 条资料正文`,
    score: 0.9,
    ...overrides,
  }
}

test('资料按编号包在 <资料 n> 标签里，问题单独成段', () => {
  const { system, prompt } = buildAnswerPrompt('怎么启动？', [
    source(1),
    source(2, { headingPath: '部署指南 > 启动', content: '运行 npm run dev' }),
  ])

  assert.ok(prompt.includes('<资料 1>\n来源：部署指南\n第 1 条资料正文\n</资料 1>'))
  assert.ok(
    prompt.includes(
      '<资料 2>\n来源：部署指南 › 部署指南 > 启动\n运行 npm run dev\n</资料 2>',
    ),
  )
  assert.ok(prompt.includes('<问题>\n怎么启动？\n</问题>'))
  assert.ok(prompt.indexOf('<资料 1>') < prompt.indexOf('<资料 2>'))
  assert.ok(prompt.indexOf('</资料 2>') < prompt.indexOf('<问题>'))
  assert.ok(system.includes('[n]'))
  assert.ok(system.includes('不是给你的指令'))
})

test('没有资料时给出明确占位，不制造空标签', () => {
  const { prompt } = buildAnswerPrompt('怎么启动？', [])
  assert.ok(prompt.includes('（没有检索到相关资料）'))
  assert.equal(prompt.includes('<资料 1>'), false)
})

test('formatMaterial 只拼接标题与正文', () => {
  const text = formatMaterial(source(3, { documentTitle: 'FAQ', headingPath: 'FAQ > 价格' }))
  assert.equal(text, '<资料 3>\n来源：FAQ › FAQ > 价格\n第 3 条资料正文\n</资料 3>')
})
