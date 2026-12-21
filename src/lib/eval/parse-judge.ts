/**
 * judge 模型输出的宽容解析器（纯函数）。
 *
 * 为什么要「宽容但绝不补 0」：模型偶尔会加 ```json 围栏、前后带废话、把 8 写成 "8"。
 * 这些都不影响语义，可以接受。但字段缺失、写 "8/10"、写 null 时**必须保持 null**——
 * 补成 0 会把「没测出来」混进平均分里，平均值悄悄变低，看起来像模型答得差。
 * 这是 agent-eval 里「null ≠ 0」原则的延续。
 */

export interface JudgeVerdict {
  answerScore: number | null
  answerReason: string | null
  faithfulnessScore: number | null
  faithfulnessReason: string | null
  /** 哪些字段缺失或非法（每条一个中文说明） */
  problems: string[]
}

function tryParseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

/** 从模型原始输出里抠出一个 JSON 对象；抠不出来返回 null */
function extractObject(raw: string): Record<string, unknown> | null {
  if (typeof raw !== 'string') return null
  let text = raw.trim()
  // 去 ```json / ``` 围栏
  text = text
    .replace(/^```(?:json|JSON)?\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim()

  const direct = tryParseObject(text)
  if (direct) return direct

  // 前后有废话：取第一个 { 到最后一个 }
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first === -1 || last <= first) return null
  return tryParseObject(text.slice(first, last + 1))
}

/** 分数归一化：有限数或纯数字字符串 → 四舍五入并 clamp 到 0–10；其他一律 null */
export function normalizeScore(value: unknown): number | null {
  let n: number
  if (typeof value === 'number') {
    n = value
  } else if (typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) {
    n = Number(value.trim())
  } else {
    return null
  }
  if (!Number.isFinite(n)) return null
  return Math.min(10, Math.max(0, Math.round(n)))
}

function parseReason(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function parseJudgeVerdict(raw: string): JudgeVerdict {
  const obj = extractObject(raw)
  if (!obj) {
    return {
      answerScore: null,
      answerReason: null,
      faithfulnessScore: null,
      faithfulnessReason: null,
      problems: ['judge 输出不是合法 JSON 对象'],
    }
  }

  const problems: string[] = []

  const answerScore = normalizeScore(obj.answerScore)
  if (answerScore === null) problems.push('answerScore 缺失或不是数字')

  const answerReason = parseReason(obj.answerReason)
  if (answerReason === null) problems.push('answerReason 缺失或为空')

  const faithfulnessScore = normalizeScore(obj.faithfulnessScore)
  if (faithfulnessScore === null) problems.push('faithfulnessScore 缺失或不是数字')

  const faithfulnessReason = parseReason(obj.faithfulnessReason)
  if (faithfulnessReason === null) problems.push('faithfulnessReason 缺失或为空')

  return { answerScore, answerReason, faithfulnessScore, faithfulnessReason, problems }
}
