/**
 * 回答里的引用标记 `[n]` 的解析、校验与渲染分段。
 *
 * 约定：只认 ASCII 方括号里的正整数且不带前导零 —— `[1]` 是引用，
 * `[01]`、`[1,2]`、`【1】`、`[0]` 都不是（当作普通文字）。
 * 保持规则简单，写进 README，不猜模型的各种变体。
 */

const CITATION_PATTERN = /\[([1-9]\d*)\]/g

export interface CitationValidation {
  /** 出现过的不同编号，按首次出现顺序 */
  cited: number[]
  /** 在 1..sourceCount 范围内的编号 */
  valid: number[]
  /** 越界编号（如只有 3 个来源却引了 [9]） */
  invalid: number[]
}

export function validateCitations(text: string, sourceCount: number): CitationValidation {
  const cited: number[] = []
  const valid: number[] = []
  const invalid: number[] = []
  const seen = new Set<number>()

  for (const match of text.matchAll(CITATION_PATTERN)) {
    const n = Number(match[1])
    if (seen.has(n)) continue
    seen.add(n)
    cited.push(n)
    if (n >= 1 && n <= sourceCount) valid.push(n)
    else invalid.push(n)
  }

  return { cited, valid, invalid }
}

export type CitationSegment =
  | { type: 'text'; text: string }
  | { type: 'citation'; n: number; raw: string }

/**
 * 把回答拆成文本段和可点击的引用段（供 UI 渲染）。
 * 越界编号和非法写法都留在普通文本段里 —— 不把「不是有效来源的东西」做成可点击的芯片。
 */
export function splitCitationSegments(text: string, sourceCount: number): CitationSegment[] {
  const segments: CitationSegment[] = []
  let cursor = 0

  for (const match of text.matchAll(CITATION_PATTERN)) {
    const n = Number(match[1])
    const index = match.index ?? 0
    const isUsable = n >= 1 && n <= sourceCount

    if (!isUsable) continue // 留给后面的整段文本处理

    if (index > cursor) segments.push({ type: 'text', text: text.slice(cursor, index) })
    segments.push({ type: 'citation', n, raw: match[0] })
    cursor = index + match[0].length
  }

  if (cursor < text.length) segments.push({ type: 'text', text: text.slice(cursor) })
  return segments
}
