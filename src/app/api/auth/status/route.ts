import { NextResponse } from 'next/server'
import { AUTH_COOKIE, checkRequestAuth, isAuthEnabled, readCookie } from '@/lib/auth'

// 给页头的「退出」按钮探测：当前是否启用了口令、这次请求是否已登录
export async function GET(request: Request) {
  const state = checkRequestAuth(readCookie(request.headers.get('cookie'), AUTH_COOKIE))
  if (state === 'ok') {
    return NextResponse.json({ enabled: isAuthEnabled(), authed: true })
  }
  if (state === 'unconfigured') {
    return NextResponse.json(
      { error: '服务尚未配置访问口令（APP_PASSWORD）' },
      { status: 503 },
    )
  }
  return NextResponse.json({ error: '需要先输入访问口令' }, { status: 401 })
}
