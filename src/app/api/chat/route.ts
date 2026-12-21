import { NextResponse } from 'next/server'
import { z } from 'zod'
import { denyUnauthorized } from '@/lib/auth-guard'
import { MAX_QUESTION_CHARS } from '@/lib/config'
import { describeError } from '@/lib/errors'
import { EMPTY_KB_ANSWER, prepareAnswer, startAnswerStream, type PreparedAnswer } from '@/lib/rag/answer'
import { validateCitations } from '@/lib/rag/citations'
import type {
  ChatDeltaData,
  ChatDoneData,
  ChatErrorData,
  ChatRetrievalData,
} from '@/lib/stream/events'
import { encodeSse } from '@/lib/stream/sse'

export const maxDuration = 60

const chatSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, '问题不能为空')
    .max(MAX_QUESTION_CHARS, `问题最多 ${MAX_QUESTION_CHARS} 字`),
})

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no',
}

export async function POST(request: Request) {
  // 兜底鉴权：不只看 Proxy，路由自己再验一次登录 Cookie
  const denied = denyUnauthorized(request)
  if (denied) return denied

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体必须是合法 JSON' }, { status: 400 })
  }

  const parsed = chatSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? '请求参数不合法' },
      { status: 400 },
    )
  }
  const { question } = parsed.data

  // 向量化 + 检索必须在开 SSE 之前完成：这时出错还能返回正常的 HTTP 状态码，
  // 一旦开始推流，响应头已经发出，只能发 error 事件。
  let prepared: PreparedAnswer
  try {
    prepared = await prepareAnswer(question)
  } catch (error) {
    const message = describeError(error)
    // 缺 key 是服务端配置问题（500），上游 embedding 调用失败算网关错误（502）
    const status = message.includes('ZHIPU_API_KEY') ? 500 : 502
    return NextResponse.json({ error: `检索失败：${message}` }, { status })
  }

  const { sources, prompt } = prepared
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(encodeSse(data, event)))
        } catch {
          // 客户端已断开，后面的都发不出去了
          closed = true
        }
      }
      const close = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {
          // 已经关闭/取消，忽略
        }
      }

      send('retrieval', { chunks: sources } satisfies ChatRetrievalData)

      // 空知识库：不发模型请求，直接给固定提示
      if (sources.length === 0) {
        const done: ChatDoneData = {
          text: EMPTY_KB_ANSWER,
          citations: { cited: [], valid: [], invalid: [] },
          usage: { inputTokens: 0, outputTokens: 0 },
          finishReason: 'stop',
        }
        send('delta', { text: EMPTY_KB_ANSWER } satisfies ChatDeltaData)
        send('done', done)
        close()
        return
      }

      let text = ''
      try {
        const result = startAnswerStream(prompt, request.signal)
        for await (const part of result.stream) {
          if (part.type === 'text-delta') {
            text += part.text
            send('delta', { text: part.text } satisfies ChatDeltaData)
          } else if (part.type === 'error') {
            throw part.error
          }
        }

        if (request.signal.aborted) return

        const [usage, finishReason] = await Promise.all([result.totalUsage, result.finishReason])
        const done: ChatDoneData = {
          text,
          citations: validateCitations(text, sources.length),
          usage: {
            inputTokens: usage.inputTokens ?? 0,
            outputTokens: usage.outputTokens ?? 0,
          },
          finishReason,
        }
        send('done', done)
      } catch (error) {
        // 客户端主动停止不算错误：不发 error 事件，直接收尾
        if (!request.signal.aborted) {
          console.error('[api/chat] 生成回答失败：', describeError(error))
          send('error', {
            message: '回答生成中断，请稍后重试。',
          } satisfies ChatErrorData)
        }
      } finally {
        close()
      }
    },
  })

  return new Response(stream, { headers: SSE_HEADERS })
}
