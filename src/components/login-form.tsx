'use client'

import { useState } from 'react'

export function LoginForm() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setError(null)
    if (!password) {
      setError('请输入访问口令')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      let data: { error?: string } = {}
      try {
        data = (await res.json()) as { error?: string }
      } catch {
        // 非 JSON 响应：下面按 HTTP 状态报错
      }
      if (!res.ok) throw new Error(data.error ?? `验证失败（HTTP ${res.status}）`)
      // 整页跳转回首页：让服务端按刚写入的 Cookie 重新渲染（不是 SPA 路由切换）
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 登录后需要整页刷新让服务端重新读 Cookie
      window.location.assign('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      // 只有失败才恢复按钮；成功时保持禁用直到页面跳走，避免重复提交
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-ink-soft">访问口令</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoFocus
          autoComplete="current-password"
          maxLength={200}
          className="rounded-xs border border-rule bg-paper px-3 py-2 text-ink placeholder:text-faint"
        />
      </label>

      {error ? (
        <p
          role="alert"
          className="rounded-xs border border-danger/40 bg-vermilion-soft px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-xs bg-vermilion px-4 py-2 text-sm font-medium text-sheet transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? '正在验证…' : '进入'}
      </button>
    </form>
  )
}
