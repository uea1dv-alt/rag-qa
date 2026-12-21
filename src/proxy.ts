import { NextResponse, type NextRequest } from 'next/server'
import { AUTH_COOKIE, checkRequestAuth } from '@/lib/auth'

// 不需要登录就能访问的路径：登录页和登录接口自己。
// 页面用到的 JS/CSS 在 /_next/static 下，已经被下面的 matcher 排除了。
const PUBLIC_PATHS = new Set(['/login', '/api/auth/login'])

/**
 * Next.js 16 的 Proxy（原 middleware）：每个匹配的请求到达页面前先在这里过一遍访问口令。
 * - 已登录（Cookie 令牌有效）：放行
 * - 未登录：页面 302 到 /login，/api/* 直接返回 401 JSON（前端 fetch 能拿到错误信息）
 * - 生产环境没配 APP_PASSWORD：返回 503，拒绝一切访问（fail closed）
 * 注意：真正敏感的 API 路由里还有 denyUnauthorized 兜底，不只靠这一层。
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const state = checkRequestAuth(request.cookies.get(AUTH_COOKIE)?.value)
  const isApi = pathname.startsWith('/api/')

  if (PUBLIC_PATHS.has(pathname)) {
    // 已登录还访问登录页 → 直接回首页
    if (pathname === '/login' && state === 'ok') {
      return NextResponse.redirect(new URL('/', request.url))
    }
    return NextResponse.next()
  }

  if (state === 'ok') return NextResponse.next()

  if (state === 'unconfigured') {
    if (isApi) {
      return NextResponse.json(
        { error: '服务尚未配置访问口令（APP_PASSWORD）' },
        { status: 503 },
      )
    }
    return new NextResponse('服务尚未配置访问口令（APP_PASSWORD），暂时无法访问。', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }

  if (isApi) {
    return NextResponse.json({ error: '需要先输入访问口令' }, { status: 401 })
  }
  return NextResponse.redirect(new URL('/login', request.url))
}

export const config = {
  // 排除 Next 静态资源、图片优化、favicon 和常见静态文件后缀，否则登录页自己的资源会被拦
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|gif|svg|ico|webp|woff2?|ttf|map)$).*)',
  ],
}
