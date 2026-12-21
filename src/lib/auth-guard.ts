import { NextResponse } from 'next/server'
import { AUTH_COOKIE, checkRequestAuth, readCookie } from './auth'

/**
 * 路由处理器里的兜底检查：不假定 Proxy 一定先跑过（纵深防御，代理配置以后改了也不会裸奔）。
 * 放行返回 null，否则返回 401 / 503 的 JSON 响应。
 */
export function denyUnauthorized(request: Request): NextResponse | null {
  const state = checkRequestAuth(readCookie(request.headers.get('cookie'), AUTH_COOKIE))
  if (state === 'ok') return null
  if (state === 'unconfigured') {
    return NextResponse.json(
      { error: '服务尚未配置访问口令（APP_PASSWORD）' },
      { status: 503 },
    )
  }
  return NextResponse.json({ error: '需要先输入访问口令' }, { status: 401 })
}
