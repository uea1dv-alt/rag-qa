'use client'

import { useEffect, useState } from 'react'

/**
 * 页头的「退出」按钮：只有启用了口令且当前已登录才显示。
 * 状态在浏览器挂载后探测（静态预渲染的 /docs 也能正确显示），未启用口令的本地开发不显示。
 */
export function LogoutButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/status', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ enabled?: boolean; authed?: boolean }>) : null))
      .then((data) => {
        if (!cancelled) setVisible(Boolean(data?.enabled && data?.authed))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } finally {
      // 退出后整页跳到登录页，清掉客户端残留的页面状态
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 退出登录需要整页刷新
      window.location.assign('/login')
    }
  }

  if (!visible) return null
  return (
    <button
      type="button"
      onClick={() => void handleLogout()}
      className="ml-1 rounded-xs px-2 py-1.5 text-xs text-muted transition-colors hover:text-vermilion"
    >
      退出
    </button>
  )
}
