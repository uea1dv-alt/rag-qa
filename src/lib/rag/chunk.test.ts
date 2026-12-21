import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chunkMarkdown } from './chunk'

describe('Markdown 切块', () => {
  it('空输入、纯空白返回空数组', () => {
    assert.deepEqual(chunkMarkdown(''), [])
    assert.deepEqual(chunkMarkdown(' \n\t\r\n '), [])
  })

  it('短文就是一块，headingPath 为空，内容原样', () => {
    const chunks = chunkMarkdown('这是一段很短的说明。')
    assert.equal(chunks.length, 1)
    assert.deepEqual(chunks[0], { index: 0, headingPath: '', content: '这是一段很短的说明。' })
  })

  it('标题层级生成 headingPath，同级/更高级标题正确出栈', () => {
    const md = [
      '# 安装指南',
      '总述内容。',
      '## 环境要求',
      '需要 Node 24。',
      '### 系统依赖',
      '先装依赖。',
      '## 启动',
      '运行命令即可。',
      '# 常见问题',
      '先看日志。',
    ].join('\n')

    const chunks = chunkMarkdown(md)
    assert.deepEqual(
      chunks.map((c) => c.headingPath),
      ['安装指南', '安装指南 > 环境要求', '安装指南 > 环境要求 > 系统依赖', '安装指南 > 启动', '常见问题'],
    )
    // 标题行本身不进正文；正文前带 headingPath 前缀
    assert.equal(chunks[1].content, '安装指南 > 环境要求\n\n需要 Node 24。')
    assert.ok(!chunks[1].content.includes('## 环境要求'))
  })

  it('围栏代码块里的 # 不是标题（``` 和 ~~~ 都测）', () => {
    const md = [
      '# 脚本',
      '```bash',
      '# 这是 shell 注释，不是标题',
      'echo hello',
      '```',
      '~~~',
      '# 也不是标题',
      '~~~',
      '## 结尾',
      '正常小节。',
    ].join('\n')

    const chunks = chunkMarkdown(md)
    assert.deepEqual(
      chunks.map((c) => c.headingPath),
      ['脚本', '脚本 > 结尾'],
    )
    assert.ok(chunks[0].content.includes('# 这是 shell 注释，不是标题'))
    assert.ok(chunks[0].content.includes('# 也不是标题'))
  })

  it('正文开头的无标题部分 headingPath 为空', () => {
    const chunks = chunkMarkdown('前言一句。\n\n# 开始\n正文。')
    assert.equal(chunks[0].headingPath, '')
    assert.equal(chunks[0].content, '前言一句。')
    assert.equal(chunks[1].headingPath, '开始')
  })

  it('只有标题没有正文的小节不产生块', () => {
    const chunks = chunkMarkdown('# 空标题\n\n# 有内容\n这里才有字。')
    assert.equal(chunks.length, 1)
    assert.equal(chunks[0].headingPath, '有内容')
  })

  it('CRLF 与 LF 输出完全一致', () => {
    const lf = '# 标题\n\n第一段。\n\n第二段。\n'
    const crlf = lf.replace(/\n/g, '\r\n')
    assert.deepEqual(chunkMarkdown(crlf), chunkMarkdown(lf))
  })

  it('长文（无标点）会被切多块，每块不超长，尾块不丢字', () => {
    const body = '甲'.repeat(2500)
    const chunks = chunkMarkdown(body, { chunkChars: 500, overlapChars: 100 })

    assert.ok(chunks.length >= 5)
    for (const chunk of chunks) assert.ok(chunk.content.length <= 500, `块 ${chunk.index} 超长`)
    // 起点是正文开头，终点是正文结尾
    assert.ok(chunks[0].content.startsWith('甲'))
    assert.ok(chunks[chunks.length - 1].content.endsWith('甲'))
    // 索引连续
    assert.deepEqual(
      chunks.map((c) => c.index),
      chunks.map((_, i) => i),
    )
  })

  it('无标点长文相邻块确实有重叠', () => {
    const body = 'x'.repeat(2500)
    const chunks = chunkMarkdown(body, { chunkChars: 500, overlapChars: 100 })
    // 每块长度恰好是预算（无断点可找）
    assert.equal(chunks[0].content.length, 500)
    assert.equal(chunks[1].content.slice(0, 100), chunks[0].content.slice(-100))
    // 覆盖完整：所有字符拼起来（去掉相邻重叠）等于原文
    let rebuilt = chunks[0].content
    for (let i = 1; i < chunks.length; i++) {
      const prev = chunks[i - 1].content
      const overlap = chunks[i].content.slice(0, 100)
      assert.equal(overlap, prev.slice(-100))
      rebuilt += chunks[i].content.slice(100)
    }
    assert.equal(rebuilt, body)
  })

  it('优先在段落空行处断开', () => {
    const para1 = '第一段内容。'.repeat(60) // 360 字
    const para2 = '第二段内容。'.repeat(60)
    const chunks = chunkMarkdown(`${para1}\n\n${para2}`, { chunkChars: 500, overlapChars: 100 })
    assert.ok(chunks.length >= 2)
    // 第一块在段落边界结束，不包含第二段
    assert.equal(chunks[0].content, para1)
  })

  it('句末标点断点优先于硬切', () => {
    const sentence = '这是一个完整句子。' // 9 字
    const body = sentence.repeat(150)
    const chunks = chunkMarkdown(body, { chunkChars: 400, overlapChars: 50 })
    for (const chunk of chunks.slice(0, -1)) {
      assert.ok(chunk.content.endsWith('。'), `块 ${chunk.index} 没有切在句号后：${chunk.content.slice(-5)}`)
    }
  })

  it('英文长句在句点后断开', () => {
    const body = 'This is a sentence. '.repeat(80)
    const chunks = chunkMarkdown(body, { chunkChars: 300, overlapChars: 40 })
    assert.ok(chunks.length > 1)
    for (const chunk of chunks) assert.ok(chunk.content.length <= 300)
  })

  it('超过 1/3 的长 headingPath 会被截断，正文不超 chunkChars', () => {
    const longTitle = '很长的标题'.repeat(80)
    const body = '正文内容。'.repeat(300)
    const chunks = chunkMarkdown(`# ${longTitle}\n${body}`, { chunkChars: 400, overlapChars: 0 })
    assert.ok(chunks.length > 0)
    for (const chunk of chunks) {
      assert.ok(chunk.content.length <= 400, `长度 ${chunk.content.length}`)
      const [firstLine, , rest] = chunk.content.split('\n')
      assert.ok(firstLine.length <= Math.floor(400 / 3))
      assert.ok(firstLine.endsWith('…'))
      assert.ok(rest === undefined || rest.length < 400)
    }
    // headingPath 字段本身保留完整路径（截断只影响内容前缀）
    assert.equal(chunks[0].headingPath, longTitle)
  })

  it('含 emoji（surrogate pair）的硬切不会把字符切成两半', () => {
    const body = '😀'.repeat(400) // 每字 2 个 UTF-16 码元
    const chunks = chunkMarkdown(body, { chunkChars: 201, overlapChars: 0 })
    for (const chunk of chunks) {
      assert.ok(chunk.content.length <= 201)
      // 每个码元都能配对：没有孤立的高/低代理
      assert.equal(chunk.content.length % 2, 0, `块 ${chunk.index} 长度 ${chunk.content.length}`)
      assert.ok(!/�/.test(chunk.content))
    }
  })

  it('确定性：同样输入两次结果完全一样', () => {
    const md = '# A\n' + '甲。'.repeat(500) + '\n## B\n' + '乙。'.repeat(500)
    assert.deepEqual(chunkMarkdown(md), chunkMarkdown(md))
  })

  it('非法参数抛异常', () => {
    assert.throws(() => chunkMarkdown('abc', { chunkChars: 199 }), /chunkChars/)
    assert.throws(() => chunkMarkdown('abc', { chunkChars: 400.5 }), /chunkChars/)
    assert.throws(() => chunkMarkdown('abc', { chunkChars: 400, overlapChars: 400 }), /overlapChars/)
    assert.throws(() => chunkMarkdown('abc', { chunkChars: 400, overlapChars: -1 }), /overlapChars/)
    assert.throws(() => chunkMarkdown('abc', { chunkChars: 400, overlapChars: 1.5 }), /overlapChars/)
  })
})
