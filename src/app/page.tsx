import { Suspense } from 'react'
import { connection } from 'next/server'
import { ChatPanel } from '@/components/chat-panel'
import { SiteHeader } from '@/components/site-header'
import { prisma } from '@/lib/db'

export const metadata = {
  title: { absolute: '问答 · rag-qa' },
}

// 读库的部分放在 Suspense 里：Cache Components 会把静态外壳先预渲染，这块等请求时再算
async function loadKbSummary(): Promise<{ docCount: number; chunkCount: number } | null> {
  try {
    const [docCount, chunkAgg] = await Promise.all([
      prisma.document.count(),
      prisma.document.aggregate({ _sum: { chunkCount: true } }),
    ])
    return { docCount, chunkCount: chunkAgg._sum.chunkCount ?? 0 }
  } catch {
    return null
  }
}

async function KbSummary() {
  await connection()
  const summary = await loadKbSummary()
  if (!summary) return <p className="text-xs text-muted">知识库状态暂不可用</p>
  return (
    <p className="num text-xs text-muted">
      知识库 {summary.docCount} 篇 · {summary.chunkCount} 块
    </p>
  )
}

export default function Home() {
  return (
    <>
      <SiteHeader current="chat" />
      <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-5">
          <div>
            <h1 className="serif-zh text-3xl tracking-tight text-ink">问答</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
              先在文档库入库资料，再在这里提问：系统检索最相关的片段，只依据它们作答，并逐条标出来源。
            </p>
          </div>
          <Suspense fallback={<p className="num text-xs text-muted">正在读取知识库…</p>}>
            <KbSummary />
          </Suspense>
        </div>
        <ChatPanel />
      </main>
    </>
  )
}
