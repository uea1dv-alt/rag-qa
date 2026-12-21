import { DocsClient } from '@/components/docs-client'
import { SiteHeader } from '@/components/site-header'

export const metadata = {
  title: '文档库',
}

export default function DocsPage() {
  return (
    <>
      <SiteHeader current="docs" />
      <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-5">
          <div>
            <h1 className="serif-zh text-3xl tracking-tight text-ink">文档库</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
              粘贴或选择 Markdown / 纯文本文件。入库时自动按标题切块，并用 embedding-3 生成 1024
              维向量。
            </p>
          </div>
        </div>
        <div className="mt-8">
          <DocsClient />
        </div>
      </main>
    </>
  )
}
