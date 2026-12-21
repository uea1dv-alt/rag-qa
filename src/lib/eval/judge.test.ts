import test from 'node:test'
import assert from 'node:assert/strict'
import { ANSWER_MODEL, JUDGE_MODEL } from '../config'
import type { RetrievedSource } from '../rag/sources'
import { buildJudgePrompt, JUDGE_SYSTEM_PROMPT } from './judge'

const source: RetrievedSource = {
  n: 1,
  id: 'c1',
  documentId: 'd1',
  documentTitle: '部署指南',
  chunkIndex: 0,
  headingPath: '部署指南 > 端口',
  content: '部署指南 > 端口\n\n服务默认端口是 4100。',
  score: 0.8,
}

test('judge 模型必须与作答模型不同', () => {
  assert.notEqual(JUDGE_MODEL, ANSWER_MODEL)
})

test('judge prompt 包含问题、参考答案、待评回答和编号资料', () => {
  const { system, prompt } = buildJudgePrompt({
    question: '默认端口是多少？',
    referenceAnswer: '4100。',
    answer: '服务默认端口是 4100 [1]。',
    sources: [source],
  })

  assert.ok(system.includes('answerScore'))
  assert.ok(system.includes('faithfulnessScore'))
  assert.ok(system.includes('JSON'))
  assert.ok(prompt.includes('<问题>\n默认端口是多少？\n</问题>'))
  assert.ok(prompt.includes('<参考答案>\n4100。\n</参考答案>'))
  assert.ok(prompt.includes('<待评回答>\n服务默认端口是 4100 [1]。\n</待评回答>'))
  assert.ok(prompt.includes('<资料 1>'))
  assert.ok(prompt.includes('服务默认端口是 4100'))
})

test('没有检索资料和空回答时有明确占位', () => {
  const { prompt } = buildJudgePrompt({
    question: 'q',
    referenceAnswer: 'r',
    answer: '   ',
    sources: [],
  })
  assert.ok(prompt.includes('（没有检索到资料）'))
  assert.ok(prompt.includes('（模型没有生成任何内容）'))
  assert.equal(prompt.includes('<资料 1>'), false)
  assert.ok(JUDGE_SYSTEM_PROMPT.includes('如实说明'))
})
