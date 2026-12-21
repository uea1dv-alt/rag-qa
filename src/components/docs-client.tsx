'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { stripChunkHeadingPrefix } from '@/lib/rag/display'

const MAX_TITLE_CHARS = 120
const MAX_DOC_CHARS = 60_000

interface DocumentSummary {
  id: string
  title: string
  sourceType: string
  fileName: string | null
  charCount: number
  chunkCount: number
  embeddingModel: string
  embeddingDimensions: number
  createdAt: string
}

interface ChunkItem {
  id: string
  chunkIndex: number
  headingPath: string
  content: string
}

async function readJson(response: Response): Promise<{ error?: string } & Record<string, unknown>> {
  try {
    return (await response.json()) as { error?: string } & Record<string, unknown>
  } catch {
    return { error: `服务返回了非 JSON 响应（HTTP ${response.status}）` }
  }
}

export function DocsClient() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([])
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)

  const [openChunks, setOpenChunks] = useState<Record<string, ChunkItem[]>>({})
  const [chunksLoading, setChunksLoading] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadDocuments = useCallback(async () => {
    setListLoading(true)
    setListError(null)
    try {
      const res = await fetch('/api/documents', { cache: 'no-store' })
      const data = await readJson(res)
      if (!res.ok) throw new Error(data.error ?? `读取文档失败（HTTP ${res.status}）`)
      setDocuments((data.documents as DocumentSummary[]) ?? [])
    } catch (error) {
      setListError(error instanceof Error ? error.message : String(error))
    } finally {
      setListLoading(false)
    }
  }, [])

  // 首次加载：所有 setState 都在 promise 回调里（不在 effect 体内同步调用），避免级联渲染
  useEffect(() => {
    let cancelled = false
    fetch('/api/documents', { cache: 'no-store' })
      .then(async (res) => {
        const data = await readJson(res)
        if (!res.ok) throw new Error(data.error ?? `读取文档失败（HTTP ${res.status}）`)
        return data
      })
      .then((data) => {
        if (!cancelled) setDocuments((data.documents as DocumentSummary[]) ?? [])
      })
      .catch((error: unknown) => {
        if (!cancelled) setListError(error instanceof Error ? error.message : String(error))
      })
      .finally(() => {
        if (!cancelled) setListLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setFormError(null)
    setFormSuccess(null)
    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
      setFormError('目前只支持 .md / .txt 文本文件')
      event.target.value = ''
      return
    }
    try {
      const content = await file.text()
      setText(content)
      setFileName(file.name)
      if (!title.trim()) setTitle(file.name.replace(/\.(md|markdown|txt)$/i, '').slice(0, MAX_TITLE_CHARS))
      if (content.length > MAX_DOC_CHARS) {
        setFormError(`文件有 ${content.length} 字符，超过 ${MAX_DOC_CHARS} 上限`)
      }
    } catch {
      setFormError('读取文件失败，请重试')
    }
  }

  function clearFile() {
    setFileName(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setFormError(null)
    setFormSuccess(null)

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setFormError('请填写标题')
      return
    }
    if (text.length === 0) {
      setFormError('请粘贴内容或选择文件')
      return
    }
    if (text.length > MAX_DOC_CHARS) {
      setFormError(`文档有 ${text.length} 字符，超过 ${MAX_DOC_CHARS} 上限`)
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: trimmedTitle,
          text,
          sourceType: fileName ? 'upload' : 'paste',
          ...(fileName ? { fileName } : {}),
        }),
      })
      const data = await readJson(res)
      if (!res.ok) throw new Error(data.error ?? `入库失败（HTTP ${res.status}）`)

      const doc = data.document as DocumentSummary
      setFormSuccess(`已入库「${doc.title}」：${doc.chunkCount} 块，${doc.charCount} 字符`)
      setTitle('')
      setText('')
      clearFile()
      await loadDocuments()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error))
    } finally {
      setSubmitting(false)
    }
  }

  async function toggleChunks(id: string) {
    setActionError(null)
    if (openChunks[id]) {
      setOpenChunks((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      return
    }
    setChunksLoading(id)
    try {
      const res = await fetch(`/api/documents/${id}/chunks`, { cache: 'no-store' })
      const data = await readJson(res)
      if (!res.ok) throw new Error(data.error ?? `读取切块失败（HTTP ${res.status}）`)
      setOpenChunks((prev) => ({ ...prev, [id]: (data.chunks as ChunkItem[]) ?? [] }))
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error))
    } finally {
      setChunksLoading(null)
    }
  }

  async function deleteDocument(doc: DocumentSummary) {
    if (!window.confirm(`确定删除「${doc.title}」及其全部 ${doc.chunkCount} 个切块？`)) return
    setActionError(null)
    try {
      const res = await fetch(`/api/documents/${doc.id}`, { method: 'DELETE' })
      const data = await readJson(res)
      if (!res.ok) throw new Error(data.error ?? `删除失败（HTTP ${res.status}）`)
      setOpenChunks((prev) => {
        const next = { ...prev }
        delete next[doc.id]
        return next
      })
      await loadDocuments()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section aria-labelledby="ingest-heading" className="rounded-xs border border-rule bg-sheet p-5">
        <h2 id="ingest-heading" className="serif-zh text-xl text-ink">
          添加文档
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-soft">标题</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={MAX_TITLE_CHARS}
              placeholder="例如：部署指南"
              className="rounded-xs border border-rule bg-paper px-3 py-2 text-ink placeholder:text-faint"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-soft">或选择 .md / .txt 文件</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              onChange={handleFileChange}
              className="text-sm text-muted file:mr-3 file:rounded-xs file:border file:border-rule file:bg-sheet-2 file:px-3 file:py-1.5 file:text-ink-soft"
            />
            {fileName ? (
              <span className="flex items-center gap-2 text-xs text-muted">
                已读取：{fileName}
                <button
                  type="button"
                  onClick={clearFile}
                  className="underline decoration-rule underline-offset-2 hover:text-vermilion"
                >
                  清除
                </button>
              </span>
            ) : null}
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="flex items-baseline justify-between text-ink-soft">
              <span>正文（Markdown）</span>
              <span className="num text-xs text-muted">
                {text.length} / {MAX_DOC_CHARS}
              </span>
            </span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={10}
              maxLength={MAX_DOC_CHARS}
              placeholder={'# 标题\n\n正文内容……'}
              className="resize-y rounded-xs border border-rule bg-paper px-3 py-2 font-mono text-[13px] leading-relaxed text-ink placeholder:text-faint"
            />
          </label>

          {formError ? (
            <p role="alert" className="rounded-xs border border-danger/40 bg-vermilion-soft px-3 py-2 text-sm text-danger">
              {formError}
            </p>
          ) : null}
          {formSuccess ? (
            <p role="status" className="rounded-xs border border-olive/40 bg-sheet-2 px-3 py-2 text-sm text-olive">
              {formSuccess}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="self-start rounded-xs bg-vermilion px-4 py-2 text-sm font-medium text-sheet transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? '正在切块并向量化…' : '入库'}
          </button>
        </form>
      </section>

      <section aria-labelledby="list-heading" className="min-w-0">
        <div className="flex items-baseline justify-between">
          <h2 id="list-heading" className="serif-zh text-xl text-ink">
            已入库文档
          </h2>
          <span className="num text-xs text-muted">{documents.length} 篇</span>
        </div>

        {actionError ? (
          <p role="alert" className="mt-3 rounded-xs border border-danger/40 bg-vermilion-soft px-3 py-2 text-sm text-danger">
            {actionError}
          </p>
        ) : null}

        {listLoading ? <p className="mt-4 text-sm text-muted">正在读取…</p> : null}
        {listError ? (
          <div className="mt-4 rounded-xs border border-danger/40 bg-vermilion-soft px-3 py-2 text-sm text-danger">
            <p>{listError}</p>
            <button type="button" onClick={() => void loadDocuments()} className="mt-2 underline">
              重试
            </button>
          </div>
        ) : null}
        {!listLoading && !listError && documents.length === 0 ? (
          <p className="mt-4 rounded-xs border border-dashed border-rule px-4 py-8 text-center text-sm text-muted">
            还没有文档。先在左侧添加一篇，再来提问。
          </p>
        ) : null}

        <ul className="mt-4 flex flex-col gap-3">
          {documents.map((doc) => {
            const chunks = openChunks[doc.id]
            return (
              <li key={doc.id} className="rounded-xs border border-rule bg-sheet">
                <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h3 className="font-medium text-ink">{doc.title}</h3>
                    <p className="num mt-1 text-xs text-muted">
                      {doc.chunkCount} 块 · {doc.charCount} 字符 · {doc.sourceType === 'upload' ? `上传 ${doc.fileName ?? ''}` : '粘贴'} ·{' '}
                      {new Date(doc.createdAt).toLocaleString('zh-CN', { hour12: false })}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => void toggleChunks(doc.id)}
                      disabled={chunksLoading === doc.id}
                      className="text-ink-soft underline decoration-rule underline-offset-4 hover:text-vermilion disabled:opacity-50"
                    >
                      {chunksLoading === doc.id ? '读取中…' : chunks ? '收起切块' : '查看切块'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteDocument(doc)}
                      className="text-danger underline decoration-rule underline-offset-4 hover:opacity-80"
                    >
                      删除
                    </button>
                  </div>
                </div>

                {chunks ? (
                  <ol className="border-t border-rule-soft bg-paper/60 px-4 py-3">
                    {chunks.map((chunk) => (
                      <li key={chunk.id} className="border-b border-rule-soft py-3 last:border-b-0">
                        <p className="num text-xs text-muted">
                          #{chunk.chunkIndex}
                          {chunk.headingPath ? ` · ${chunk.headingPath}` : ' · （无标题）'}
                        </p>
                        <pre className="mt-1.5 whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-ink-soft">
                          {stripChunkHeadingPrefix(chunk.content, chunk.headingPath)}
                        </pre>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
