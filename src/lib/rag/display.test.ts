import test from 'node:test'
import assert from 'node:assert/strict'
import { stripChunkHeadingPrefix } from './display'

test('去掉与 headingPath 完全相同的正文前缀', () => {
  const content = '部署指南 > 端口\n\n服务默认端口是 4100。'
  assert.equal(stripChunkHeadingPrefix(content, '部署指南 > 端口'), '服务默认端口是 4100。')
})

test('headingPath 过长被截断成 … 时也能识别前缀', () => {
  const content = '部署指南 > 很长很长…\n\n正文内容。'
  assert.equal(
    stripChunkHeadingPrefix(content, '部署指南 > 很长很长的标题'),
    '正文内容。',
  )
})

test('前缀对不上、没有空行或 headingPath 为空时原样返回', () => {
  assert.equal(stripChunkHeadingPrefix('别的文字\n\n正文', '部署指南'), '别的文字\n\n正文')
  assert.equal(stripChunkHeadingPrefix('只有一行', '部署指南'), '只有一行')
  assert.equal(stripChunkHeadingPrefix('部署指南\n\n正文', ''), '部署指南\n\n正文')
})
