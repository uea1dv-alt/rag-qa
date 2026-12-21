'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { RetrievedSource } from '@/lib/rag/sources'
import type {
  ChatDeltaData,
  ChatDoneData,
  ChatErrorData,
  ChatRetrievalData,
} from '@/lib/stream/events'
import { createSseDecoder, type SseMessage } from '@/lib/stream/sse'

/**
 * 管理一次「提问 → 检索 → 流式回答」的完整生命周期。
 *
 * 为什么用 fetch + ReadableStream 而不是 EventSource：
 * EventSource 只能发 GET、不能带请求体（问题放不进 URL），也不能中途取消；
 * fetch 的 response.body 拿到的是同一套 SSE 字节流，配上纯函数 createSseDecoder 就能解析。
 *
 * 一轮只保留最新问题（v1 不做多轮改写和聊天记录）。
 */

export type ChatPhase = 'idle' | 'retrieving' | 'streaming' | 'done' | 'stopped' | 'error'

export interface ChatTurn {
  id: string
  question: string
  phase: ChatPhase
  sources: RetrievedSource[]
  answer: string
  citations: ChatDoneData['citations'] | null
  usage: ChatDoneData['usage'] | null
  finishReason: string | null
  error: string | null
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown }
    if (typeof data.error === 'string' && data.error.length > 0) return data.error
  } catch {
    // 响应不是 JSON（比如代理返回的 HTML 错误页），用状态码兜底
  }
  return `请求失败（HTTP ${response.status}）`
}

export function useRagChat() {
  const [turn, setTurn] = useState<ChatTurn | null>(null)
  const currentRef = useRef<{
    controller: AbortController
    turnId: string
    stoppedByUser: boolean
  } | null>(null)
  const seqRef = useRef(0)

  const patchFor = useCallback((turnId: string, updater: (prev: ChatTurn) => ChatTurn) => {
    setTurn((prev) => (prev && prev.id === turnId ? updater(prev) : prev))
  }, [])

  const ask = useCallback(
    async (rawQuestion: string) => {
      const question = rawQuestion.trim()
      if (!question) return

      // 上一轮还在跑：先停掉，避免两路事件写进同一个 turn
      currentRef.current?.controller.abort()

      const controller = new AbortController()
      const turnId = `turn-${++seqRef.current}`
      const run = { controller, turnId, stoppedByUser: false }
      currentRef.current = run

      setTurn({
        id: turnId,
        question,
        phase: 'retrieving',
        sources: [],
        answer: '',
        citations: null,
        usage: null,
        finishReason: null,
        error: null,
      })

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question }),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error(await readErrorMessage(response))
        if (!response.body) throw new Error('服务没有返回可读取的数据流')

        const reader = response.body.getReader()
        const textDecoder = new TextDecoder()
        const pushSse = createSseDecoder()
        let terminal = false

        const handle = (message: SseMessage) => {
          let data: unknown
          try {
            data = JSON.parse(message.data)
          } catch {
            throw new Error('服务返回了无法解析的事件数据')
          }

          switch (message.event) {
            case 'retrieval': {
              const payload = data as ChatRetrievalData
              patchFor(turnId, (prev) => ({
                ...prev,
                sources: payload.chunks,
                phase: prev.phase === 'stopped' ? prev.phase : 'streaming',
              }))
              break
            }
            case 'delta': {
              const payload = data as ChatDeltaData
              patchFor(turnId, (prev) => ({
                ...prev,
                answer: prev.answer + payload.text,
                phase: prev.phase === 'stopped' ? prev.phase : 'streaming',
              }))
              break
            }
            case 'done': {
              const payload = data as ChatDoneData
              terminal = true
              patchFor(turnId, (prev) => ({
                ...prev,
                answer: payload.text,
                citations: payload.citations,
                usage: payload.usage,
                finishReason: payload.finishReason,
                phase: prev.phase === 'stopped' ? prev.phase : 'done',
              }))
              break
            }
            case 'error': {
              const payload = data as ChatErrorData
              terminal = true
              patchFor(turnId, (prev) => ({
                ...prev,
                error: payload.message,
                phase: prev.phase === 'stopped' ? prev.phase : 'error',
              }))
              break
            }
            default:
              break
          }
        }

        while (!terminal) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk = textDecoder.decode(value, { stream: true })
          for (const message of pushSse(chunk)) {
            handle(message)
            if (terminal) break
          }
        }
        if (terminal) await reader.cancel().catch(() => {})

        if (!terminal) {
          // 流在 done / error 之前就结束了（服务崩溃或网络断）
          if (run.stoppedByUser) {
            patchFor(turnId, (prev) => ({ ...prev, phase: 'stopped' }))
          } else {
            patchFor(turnId, (prev) => ({
              ...prev,
              phase: 'error',
              error: '连接意外中断，回答可能不完整，请重试。',
            }))
          }
        }
      } catch (error) {
        if (controller.signal.aborted) {
          // 用户点了停止：保留已经生成的部分，不算错误
          patchFor(turnId, (prev) => ({
            ...prev,
            phase: run.stoppedByUser ? 'stopped' : prev.phase,
          }))
        } else {
          patchFor(turnId, (prev) => ({
            ...prev,
            phase: 'error',
            error: error instanceof Error ? error.message : String(error),
          }))
        }
      } finally {
        if (currentRef.current === run) currentRef.current = null
      }
    },
    [patchFor],
  )

  const stop = useCallback(() => {
    const run = currentRef.current
    if (!run) return
    run.stoppedByUser = true
    patchFor(run.turnId, (prev) =>
      prev.phase === 'retrieving' || prev.phase === 'streaming'
        ? { ...prev, phase: 'stopped' }
        : prev,
    )
    run.controller.abort()
  }, [patchFor])

  // 组件卸载时断开连接，避免后台继续生成
  useEffect(() => {
    return () => {
      const run = currentRef.current
      if (run) {
        run.stoppedByUser = true
        run.controller.abort()
      }
    }
  }, [])

  const busy = turn?.phase === 'retrieving' || turn?.phase === 'streaming'

  return { turn, busy, ask, stop }
}
