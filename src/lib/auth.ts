import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const AUTH_COOKIE = 'rag_qa_auth'
export const AUTH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30 // 30 天

// 令牌签名时用的固定上下文：同一把口令永远算出同一个令牌，口令一换旧令牌全部失效
const TOKEN_CONTEXT = 'rag-qa-auth-v1'

export type AuthState = 'ok' | 'unconfigured' | 'unauthorized'

export function getAppPassword(): string {
  // 注意：只认 APP_PASSWORD，绝不从 NEXT_PUBLIC_ 读，也不要把值放进 NEXT_PUBLIC_（会打进前端包）
  return process.env.APP_PASSWORD ?? ''
}

export function isAuthEnabled(): boolean {
  return getAppPassword().length > 0
}

/**
 * 登录成功后写进 Cookie 的令牌：用 APP_PASSWORD 当 HMAC 密钥对固定文本签名。
 * - Cookie 里不出现口令本身
 * - 不需要在数据库里存 session，代理和路由处理器都能直接验
 * - 改口令后旧令牌立刻失效
 */
export function authTokenFor(password: string): string {
  return createHmac('sha256', password).update(TOKEN_CONTEXT).digest('hex')
}

/** 等长字符串的恒定时间比较：不会因为前面几位不同就提前返回，避免计时侧信道 */
export function tokensMatch(token: string | null | undefined, expected: string | null): boolean {
  if (!token || !expected) return false
  const a = Buffer.from(token, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** 比较用户输入的口令和配置的口令：两边先各自 sha256 成固定长度，再做恒定时间比较 */
export function passwordsMatch(input: string, expected: string): boolean {
  if (expected.length === 0) return false
  const a = createHash('sha256').update(input, 'utf8').digest()
  const b = createHash('sha256').update(expected, 'utf8').digest()
  return timingSafeEqual(a, b)
}

/**
 * 访问控制判定（纯函数，方便单测）：
 * - 配了 APP_PASSWORD：Cookie 令牌匹配才放行
 * - 没配：开发环境放行（本地不用折腾登录）；生产环境拒绝（fail closed，防止部署后忘设口令裸奔）
 */
export function evaluateAuth(
  password: string,
  isProduction: boolean,
  token: string | null | undefined,
): AuthState {
  if (password.length === 0) return isProduction ? 'unconfigured' : 'ok'
  return tokensMatch(token, authTokenFor(password)) ? 'ok' : 'unauthorized'
}

export function checkRequestAuth(token: string | null | undefined): AuthState {
  return evaluateAuth(getAppPassword(), process.env.NODE_ENV === 'production', token)
}

/** 从 Cookie 请求头里取指定名字的值；没有返回 null。Cookie 值是我们自己签的十六进制串，不需要解码 */
export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim()
  }
  return null
}
