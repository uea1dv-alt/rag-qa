import type { Metadata } from 'next'
import { LoginForm } from '@/components/login-form'

export const metadata: Metadata = {
  title: '输入访问口令',
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="block h-4 w-1.5 bg-vermilion" />
          <span className="num text-sm font-medium tracking-wide text-ink">rag-qa</span>
          <span className="serif-zh text-base text-ink-soft">文档问答台</span>
        </div>

        <div className="mt-6 rounded-xs border border-rule bg-sheet p-6">
          <h1 className="serif-zh text-2xl text-ink">输入访问口令</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            这站用共享口令限制访问，防止链接被转发后消耗模型额度。登录状态在这台设备保留 30 天。
          </p>
          <LoginForm />
        </div>
      </div>
    </main>
  )
}
