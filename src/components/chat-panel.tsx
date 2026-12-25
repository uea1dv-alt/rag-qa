'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { useRagChat } from '@/hooks/use-rag-chat'
import { MAX_QUESTION_CHARS } from '@/lib/config'
import { AnswerBody } from './answer-body'
import { SourceList } from './source-list'

function scrollBehavior(): ScrollBehavior {
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 'auto'
  }
  return 'smooth'
}

export function ChatPanel() {
  const { turn, busy, ask, stop } = useRagChat()
  const [question, setQuestion] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)
  const [activeSource, setActiveSource] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const trimmed = question.trim()
    if (!trimmed) {
      setInputError('先输入一个问题。')
      textareaRef.current?.focus()
      return
    }
    if (trimmed.length > MAX_QUESTION_CHARS) {
      setInputError(`问题最多 ${MAX_QUESTION_CHARS} 字。`)
      return
    }
    setInputError(null)
    setActiveSource(null)
    setQuestion('')
    void ask(trimmed)
  }

  function handleCitationClick(n: number) {
    setActiveSource(n)
    const target = document.getElementById(`source-${n}`)
    target?.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' })
  }

  function handleRetry() {
    if (!turn || busy) return
    setActiveSource(null)
    void ask(turn.question)
  }

  const statusText = (() => {
    if (!turn) return null
    switch (turn.phase) {
      case 'retrieving':
        return '正在检索知识库…'
      case 'streaming':
        return '正在生成回答…'
      case 'done':
        return turn.finishReason === 'length' ? '回答完成（达到长度上限）' : '回答完成'
      case 'stopped':
        return '已停止生成，保留已生成的部分。'
      case 'error':
        return '回答生成中断。'
      default:
        return null
    }
  })()

  return (
    <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem] xl:gap-10">
      <div className="min-w-0">
        <form
          onSubmit={handleSubmit}
          className="rounded-xs border border-rule bg-sheet p-4 sm:p-5"
        >
          <label htmlFor="question" className="serif-zh text-lg text-ink">
            向文档提问
          </label>
          <p id="question-hint" className="mt-1 text-xs leading-relaxed text-muted">
            只根据已入库文档回答；回答里的 [n] 对应右侧出处。
          </p>
          <textarea
            id="question"
            ref={textareaRef}
            value={question}
            onChange={(event) => {
              setQuestion(event.target.value)
              if (inputError) setInputError(null)
            }}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }
            }}
            rows={2}
            maxLength={MAX_QUESTION_CHARS}
            placeholder="例如：部署时需要配置哪些环境变量？"
            aria-describedby={inputError ? 'question-hint question-error' : 'question-hint'}
            className="mt-3 w-full resize-y rounded-xs border border-rule bg-paper px-3 py-2.5 text-[15px] leading-6 text-ink placeholder:text-faint disabled:opacity-60"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="num text-xs text-muted">
              {question.length} / {MAX_QUESTION_CHARS} · Enter 发送，Shift+Enter 换行
            </span>
            <div className="flex items-center gap-3">
              {busy ? (
                <button
                  type="button"
                  onClick={stop}
                  className="rounded-xs border border-ink-soft px-4 py-2 text-sm text-ink transition-colors hover:bg-sheet-2"
                >
                  停止生成
                </button>
              ) : null}
              <button
                type="submit"
                disabled={busy}
                className="rounded-xs bg-vermilion px-4 py-2 text-sm font-medium text-sheet transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? '生成中…' : '提问'}
              </button>
            </div>
          </div>
          {inputError ? (
            <p
              id="question-error"
              role="alert"
              className="mt-3 rounded-xs border border-danger/40 bg-vermilion-soft px-3 py-2 text-sm text-danger"
            >
              {inputError}
            </p>
          ) : null}
        </form>

        {turn ? (
          <section className="mt-8" aria-label="本轮问答">
            <header className="border-l-2 border-vermilion pl-4">
              <p className="text-xs text-muted">你的问题</p>
              <h2 className="serif-zh mt-1 text-2xl leading-snug break-words text-ink">
                {turn.question}
              </h2>
            </header>

            <div
              aria-live="polite"
              className="mt-5 flex items-center gap-2 text-sm text-muted"
            >
              <span
                aria-hidden
                className={`inline-block h-2 w-2 shrink-0 ${
                  busy
                    ? 'animate-pulse bg-vermilion'
                    : turn.phase === 'done'
                      ? 'bg-olive'
                      : 'bg-faint'
                }`}
              />
              <span>{statusText}</span>
            </div>

            {turn.error ? (
              <div
                role="alert"
                className="mt-3 rounded-xs border border-danger/40 bg-vermilion-soft px-4 py-3 text-sm text-danger"
              >
                <p>{turn.error}</p>
                {!busy ? (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="mt-2 underline decoration-danger/50 underline-offset-4 hover:opacity-80"
                  >
                    重新提问
                  </button>
                ) : null}
              </div>
            ) : null}

            {turn.answer || busy ? (
              <div className="relative mt-4 rounded-xs border border-rule bg-sheet p-5 pl-8 sm:p-7 sm:pl-11">
                <span
                  aria-hidden
                  className="absolute top-6 bottom-6 left-4 w-px bg-vermilion/25 sm:left-6"
                />
                {turn.answer ? (
                  <AnswerBody
                    text={turn.answer}
                    sourceCount={turn.sources.length}
                    activeSource={activeSource}
                    streaming={turn.phase === 'streaming'}
                    onCitationClick={handleCitationClick}
                  />
                ) : (
                  <p className="text-sm text-muted">正在查阅文档…</p>
                )}
                {turn.phase === 'done' && turn.finishReason === 'length' ? (
                  <p className="mt-4 border-t border-rule-soft pt-3 text-xs leading-relaxed text-muted">
                    回答达到长度上限，可能没有说完。可以把问题问得更具体一些。
                  </p>
                ) : null}
                {turn.phase === 'done' &&
                turn.citations &&
                turn.citations.invalid.length > 0 ? (
                  <p className="mt-3 text-xs text-danger">
                    回答里有 {turn.citations.invalid.length} 个引用编号超出了本次来源范围。
                  </p>
                ) : null}
              </div>
            ) : null}

            {turn.phase === 'stopped' && !turn.answer ? (
              <p className="mt-4 text-sm text-muted">在检索完成前已停止。</p>
            ) : null}

            {turn.phase === 'done' && turn.usage ? (
              <p className="num mt-3 text-[11px] text-muted">
                输入 {turn.usage.inputTokens} tokens · 输出 {turn.usage.outputTokens} tokens
                {turn.citations ? ` · 引用 ${turn.citations.valid.length} 处` : ''}
              </p>
            ) : null}

            {turn.phase === 'done' && turn.sources.length === 0 ? (
              <p className="mt-4 text-sm leading-relaxed text-ink-soft">
                知识库还是空的，或者这次没有匹配到资料。先到{' '}
                <Link
                  href="/docs"
                  className="text-vermilion underline underline-offset-4"
                >
                  文档库
                </Link>{' '}
                添加文档再来提问。
              </p>
            ) : null}
          </section>
        ) : (
          <p className="mt-8 max-w-2xl text-sm leading-relaxed text-muted">
            提问后会先检索文档，再只依据命中的片段作答。每条事实后带 [n]
            这样的小标记，点击可以核对原文出处；回答过程中可以随时停止。
          </p>
        )}
      </div>

      <SourceList
        sources={turn?.sources ?? []}
        activeSource={activeSource}
        hasTurn={Boolean(turn)}
      />
    </div>
  )
}
