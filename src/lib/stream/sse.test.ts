import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createSseDecoder, encodeSse } from './sse'

/**
 * SSE 编解码。
 *
 * 为什么要按各种字节大小切块测：网络一次给多少字节是不确定的。
 * 只测「整段一次喂进去」等于没测 —— 线格式的 bug 只在跨块时现形。
 */

function decodeAll(chunks: string[]) {
  const push = createSseDecoder()
  return chunks.flatMap((chunk) => push(chunk))
}

function chunkBy(text: string, size: number): string[] {
  const chunks: string[] = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks
}

function chunkRandom(text: string, seed: number): string[] {
  let state = seed
  const random = () => ((state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const chunks: string[] = []
  let i = 0
  while (i < text.length) {
    const size = 1 + Math.floor(random() * 37)
    chunks.push(text.slice(i, i + size))
    i += size
  }
  return chunks
}

const PAYLOADS = [
  { event: 'retrieval', data: JSON.stringify({ chunks: [{ n: 1, content: '第一段' }] }) },
  { event: 'delta', data: JSON.stringify({ text: '先配置 ' }) },
  { event: 'delta', data: JSON.stringify({ text: '[1]。\n换行也在正文里' }) },
  { event: 'done', data: JSON.stringify({ text: '完整回答', citations: { cited: [1], valid: [1], invalid: [] } }) },
]

const wire = PAYLOADS.map((p) => encodeSse(JSON.parse(p.data), p.event)).join('')

describe('SSE 编解码', () => {
  it('编码再解码，消息一条不少、内容不变', () => {
    assert.deepEqual(decodeAll([wire]), PAYLOADS)
  })

  it('无论网络怎么切块，结果都一样', () => {
    for (let size = 1; size <= wire.length; size++) {
      assert.deepEqual(
        decodeAll(chunkBy(wire, size)),
        PAYLOADS,
        `每 ${size} 字节一块时解析结果不一致`,
      )
    }
  })

  it('随机切块（多个种子）', () => {
    for (const seed of [1, 42, 20261221]) {
      assert.deepEqual(decodeAll(chunkRandom(wire, seed)), PAYLOADS, `seed=${seed}`)
    }
  })

  it('CRLF 换行也能解析', () => {
    assert.deepEqual(decodeAll([wire.replace(/\n/g, '\r\n')]), PAYLOADS)
  })

  it('末尾孤零零的 \\r 要先扣住，不能当换行 —— 否则事件边界会错位', () => {
    const crlf = wire.replace(/\n/g, '\r\n')
    const pieces = chunkBy(crlf, 5)
    assert.deepEqual(decodeAll(pieces), PAYLOADS)

    // 主动构造「\r 正好落在块尾、\n 在下一块开头」的情况
    const index = wire.indexOf('\n')
    const split = [wire.slice(0, index + 1).replace(/\n$/, '\r'), '\n' + wire.slice(index + 1)]
    assert.deepEqual(decodeAll(split), PAYLOADS)
  })

  it('以冒号开头的心跳注释被忽略', () => {
    assert.deepEqual(decodeAll([`: keep-alive\n\n${wire}`]), PAYLOADS)
  })

  it('没有 data 的块不产生消息', () => {
    assert.deepEqual(decodeAll(['event: ping\n\n']), [])
  })

  it('多行 data 用换行拼回去', () => {
    const [message] = decodeAll(['data: {"a":1,\ndata: "b":2}\n\n'])
    assert.equal(message.data, '{"a":1,\n"b":2}')
  })
})
