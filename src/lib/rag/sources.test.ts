import test from 'node:test'
import assert from 'node:assert/strict'
import { toRetrievedSources } from './sources'

const row = {
  id: 'c1',
  documentId: 'd1',
  documentTitle: '部署指南',
  chunkIndex: 2,
  headingPath: '部署指南 > 启动',
  content: '运行 npm run dev',
  distance: 0.2,
}

test('按距离顺序编号从 1 开始，score = 1 - distance', () => {
  const rows = [
    row,
    { ...row, id: 'c2', distance: 0.55 },
    { ...row, id: 'c3', distance: 1.1 },
  ]
  const sources = toRetrievedSources(rows)

  assert.deepEqual(
    sources.map((s) => s.n),
    [1, 2, 3],
  )
  assert.equal(sources[0].score, 0.8)
  assert.ok(Math.abs(sources[1].score - 0.45) < 1e-9)
  assert.ok(Math.abs(sources[2].score - -0.1) < 1e-9)
  assert.equal('distance' in sources[0], false)
  assert.equal(sources[0].id, 'c1')
  assert.equal(sources[0].chunkIndex, 2)
})

test('空列表返回空数组', () => {
  assert.deepEqual(toRetrievedSources([]), [])
})

test('不修改传入的对象', () => {
  const input = [{ ...row }]
  const snapshot = JSON.stringify(input)
  toRetrievedSources(input)
  assert.equal(JSON.stringify(input), snapshot)
})
