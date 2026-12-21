import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  AUTH_COOKIE,
  AUTH_COOKIE_MAX_AGE_SECONDS,
  authTokenFor,
  getAppPassword,
  passwordsMatch,
} from '@/lib/auth'

const loginSchema = z.object({
  password: z
    .string()
    .min(1, '请输入访问口令')
    .max(200, '口令过长'),
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function POST(request: Request) {
  const password = getAppPassword()
  if (password.length === 0) {
    const isProduction = process.env.NODE_ENV === 'production'
    return NextResponse.json(
      {
        error: isProduction
          ? '服务尚未配置访问口令（APP_PASSWORD）'
          : '当前未启用访问口令，直接访问即可',
      },
      { status: isProduction ? 503 : 400 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体必须是合法 JSON' }, { status: 400 })
  }

  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? '请求参数不合法' },
      { status: 400 },
    )
  }

  if (!passwordsMatch(parsed.data.password, password)) {
    // 没有完整的限流，至少故意慢一点，让在线爆破变慢
    await sleep(400)
    return NextResponse.json({ error: '口令不正确' }, { status: 401 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set(AUTH_COOKIE, authTokenFor(password), {
    httpOnly: true, // 页面 JS 读不到，降低被 XSS 偷走的风险
    sameSite: 'lax',
    secure: new URL(request.url).protocol === 'https:', // 线上 HTTPS 才加 Secure，本地 http 预览也能登录
    path: '/',
    maxAge: AUTH_COOKIE_MAX_AGE_SECONDS,
  })
  return response
}
