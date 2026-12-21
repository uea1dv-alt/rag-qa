import Link from 'next/link'
import { LogoutButton } from '@/components/logout-button'

const NAV = [
  { href: '/', label: '问答', key: 'chat' },
  { href: '/docs', label: '文档库', key: 'docs' },
] as const

export function SiteHeader({ current }: { current: 'chat' | 'docs' }) {
  return (
    <header className="sticky top-0 z-10 border-b border-rule bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <span aria-hidden className="block h-4 w-1.5 bg-vermilion" />
          <span className="num text-sm font-medium tracking-wide text-ink">rag-qa</span>
          <span className="serif-zh hidden text-base text-ink-soft sm:inline">文档问答台</span>
        </Link>
        <nav aria-label="主导航" className="flex items-center gap-1 sm:gap-2">
          {NAV.map((item) => {
            const active = item.key === current
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`rounded-xs px-3 py-1.5 text-sm transition-colors ${
                  active
                    ? 'bg-sheet-2 font-medium text-ink'
                    : 'text-ink-soft hover:text-vermilion'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
          <LogoutButton />
        </nav>
      </div>
    </header>
  )
}
