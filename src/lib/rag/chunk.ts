import { CHUNK_CHARS, OVERLAP_CHARS } from '../config'

/**
 * Markdown 切块（纯函数，不碰网络/数据库）。
 *
 * 为什么切块要单独做成纯函数：切得好不好直接决定检索能不能命中，
 * 参数（块大小、重叠）要反复调。纯函数可以毫秒级跑单测，不用每次都调 embedding 花钱。
 *
 * 策略：
 * 1. 按 ATX 标题（# / ## / ...）分节，维护标题栈得到 `headingPath`（如 "安装指南 > 环境要求"）
 *    —— 围栏代码块里的 `#` 是注释，不是标题。
 * 2. 每节正文用滑动窗口切，窗口 ≤ chunkChars，相邻块重叠约 overlapChars。
 * 3. 断点优先选段落空行，其次句末标点，其次换行/空白，实在没有标点才硬切。
 * 4. 每块内容前面带 `headingPath\n\n` 前缀 —— 小块脱离全文后仍知道自己在说什么。
 */

export interface ChunkOptions {
  chunkChars?: number
  overlapChars?: number
}

export interface ChunkDraft {
  index: number
  headingPath: string
  content: string
}

const MIN_CHUNK_CHARS = 200

interface Fence {
  char: '`' | '~'
  length: number
}

interface RawSection {
  headingPath: string
  lines: string[]
}

function normalize(text: string): string {
  // CRLF / 单独 CR 统一成 LF；去掉 NUL（Postgres 的 text 列不接受 \0）
  return text.replace(/\r\n?/g, '\n').replace(/\u0000/g, '')
}

function matchFenceOpen(line: string): Fence | null {
  const match = /^ {0,3}(`{3,}|~{3,})/.exec(line)
  if (!match) return null
  return { char: match[1][0] as '`' | '~', length: match[1].length }
}

function closesFence(line: string, fence: Fence): boolean {
  // 闭合围栏：同样字符、数量不少于开头、后面只能有空白
  const pattern = new RegExp(`^ {0,3}${fence.char}{${fence.length},}[ \\t]*$`)
  return pattern.test(line)
}

function matchHeading(line: string): { level: number; text: string } | null {
  // ATX 标题：1–6 个 # + 空白 + 标题文字，可带结尾的 ###（会被去掉）
  const match = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(line)
  if (!match) return null
  const text = match[2].trim()
  if (!text) return null
  return { level: match[1].length, text }
}

/** 按标题分节。返回的每一节还没有切块，只做了 headingPath 归属。 */
function splitSections(text: string): RawSection[] {
  const sections: RawSection[] = []
  const headingStack: { level: number; text: string }[] = []
  let fence: Fence | null = null
  let current: RawSection = { headingPath: '', lines: [] }
  sections.push(current)

  for (const line of text.split('\n')) {
    if (fence) {
      // 代码块里的内容原样进正文，不解析标题
      current.lines.push(line)
      if (closesFence(line, fence)) fence = null
      continue
    }

    const opening = matchFenceOpen(line)
    if (opening) {
      fence = opening
      current.lines.push(line)
      continue
    }

    const heading = matchHeading(line)
    if (heading) {
      // 同级或更高级标题结束之前的小节
      while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= heading.level) {
        headingStack.pop()
      }
      headingStack.push({ level: heading.level, text: heading.text })
      current = { headingPath: headingStack.map((item) => item.text).join(' > '), lines: [] }
      sections.push(current)
      continue
    }

    current.lines.push(line)
  }

  return sections
}

/** 前缀最多占 chunkChars 的三分之一，保证正文永远有足够预算 */
function buildPrefix(headingPath: string, chunkChars: number): string {
  if (!headingPath) return ''
  const maxPathChars = Math.floor(chunkChars / 3)
  const capped =
    headingPath.length > maxPathChars
      ? `${headingPath.slice(0, Math.max(1, maxPathChars - 1))}…`
      : headingPath
  return `${capped}\n\n`
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff
}

const STRONG_SENTENCE_END = new Set(['。', '！', '？', '；'])
const ASCII_SENTENCE_END = new Set(['.', '!', '?', ';'])

/** 在窗口 [start, hardEnd) 里找一个尽量自然的断点，返回切块结束位置（不含） */
function findBreak(body: string, start: number, hardEnd: number): number {
  const windowLength = hardEnd - start
  // 只在窗口后半段找断点，避免切出太短的小块
  const minEnd = start + Math.max(1, Math.floor(windowLength / 2))

  // 1. 段落空行
  const paragraph = body.lastIndexOf('\n\n', hardEnd - 2)
  if (paragraph >= minEnd) return paragraph

  // 2. 句末标点（从后往前找，尽量切在句号后）
  for (let i = hardEnd - 1; i >= minEnd; i--) {
    const char = body[i]
    if (STRONG_SENTENCE_END.has(char)) return i + 1
    if (ASCII_SENTENCE_END.has(char)) {
      // 英文句点别切进小数（3.14）或缩写里：后面必须是空白或文末
      const next = body[i + 1]
      if (next === undefined || /\s/.test(next)) return i + 1
    }
  }

  // 3. 换行或普通空白
  for (let i = hardEnd - 1; i >= minEnd; i--) {
    if (/\s/.test(body[i])) return i
  }

  // 4. 只能硬切：别把一个 surrogate pair（emoji 等）从中间切开
  if (hardEnd > start + 1 && isHighSurrogate(body.charCodeAt(hardEnd - 1))) {
    return hardEnd - 1
  }
  return hardEnd
}

/**
 * 下一块的起点在重叠区里时，尽量往后挪到句末标点/换行之后，
 * 让下一块从干净的位置开始（重叠量可能因此略小于 overlapChars，但不会丢字）。
 */
function alignToBoundary(body: string, nextStart: number, end: number): number {
  if (nextStart >= end) return nextStart
  for (let i = nextStart; i < end; i++) {
    const char = body[i]
    if (STRONG_SENTENCE_END.has(char) || char === '\n') return i + 1
  }
  return nextStart
}

export function chunkMarkdown(input: string, options: ChunkOptions = {}): ChunkDraft[] {
  const chunkChars = options.chunkChars ?? CHUNK_CHARS
  const overlapChars = options.overlapChars ?? OVERLAP_CHARS

  if (typeof input !== 'string') {
    throw new Error('切块输入必须是字符串')
  }
  if (!Number.isInteger(chunkChars) || chunkChars < MIN_CHUNK_CHARS) {
    throw new Error(`chunkChars 必须是不小于 ${MIN_CHUNK_CHARS} 的整数，收到 ${chunkChars}`)
  }
  if (!Number.isInteger(overlapChars) || overlapChars < 0 || overlapChars >= chunkChars) {
    throw new Error(`overlapChars 必须是 0 到 chunkChars-1 之间的整数，收到 ${overlapChars}`)
  }

  const normalized = normalize(input)
  if (normalized.trim().length === 0) return []

  const chunks: ChunkDraft[] = []

  for (const section of splitSections(normalized)) {
    const body = section.lines.join('\n').trim()
    if (!body) continue

    const prefix = buildPrefix(section.headingPath, chunkChars)
    const budget = chunkChars - prefix.length

    let start = 0
    while (start < body.length) {
      const hardEnd = Math.min(start + budget, body.length)
      const end = hardEnd >= body.length ? body.length : findBreak(body, start, hardEnd)
      const piece = body.slice(start, end).trim()

      if (piece) {
        chunks.push({ index: chunks.length, headingPath: section.headingPath, content: prefix + piece })
      }

      if (end >= body.length) break

      // 强制前进：即便重叠参数极端，每轮 start 至少 +1，避免死循环
      let nextStart = Math.max(start + 1, end - overlapChars)
      nextStart = alignToBoundary(body, nextStart, end)
      if (nextStart <= start) nextStart = start + 1
      start = nextStart
    }
  }

  return chunks
}
