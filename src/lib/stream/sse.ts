/**
 * SSE（Server-Sent Events）的编解码。
 *
 * 为什么用 SSE 而不是普通 JSON：回答是逐字生成的，普通响应要等整段答完才返回，
 * 用户盯着空白看十几秒。SSE 走普通 HTTP，服务端单向推，Vercel 的 serverless 函数
 * 天然支持；我们只需要「服务端说、客户端听」，不需要 WebSocket 的双向通道。
 *
 * 线格式：事件之间用**空行**分隔。
 *   event: delta
 *   data: {"text":"..."}
 *   <空行>
 */

export interface SseMessage {
  event?: string
  data: string
}

/** 服务端用：把一个对象编码成一条 SSE 消息 */
export function encodeSse(data: unknown, event?: string): string {
  const payload = JSON.stringify(data)
  // 规范要求 data 行里不能有裸换行。JSON.stringify 会把换行转义成 \n，
  // 这里仍按行拆分 —— 万一以后传了非 JSON 的 payload，不至于悄悄坏掉。
  const lines = payload
    .split('\n')
    .map((line) => `data: ${line}`)
    .join('\n')
  return `${event ? `event: ${event}\n` : ''}${lines}\n\n`
}

/**
 * 客户端用：喂进去一段一段的原始文本，吐出来已经解析好的完整消息。
 *
 * 为什么要有状态：网络一次给多少字节是**不确定的**。一条消息可能被切成三段到，
 * 三条消息也可能挤在一个 chunk 里。按 chunk 直接 JSON.parse 是最常见的 bug 来源。
 */
export function createSseDecoder() {
  let buffer = ''

  return function push(chunk: string): SseMessage[] {
    buffer += chunk

    // SSE 规范允许 CRLF、LF、单独的 CR 三种换行。统一归一成 LF 再找边界。
    //
    // 坑：末尾那个孤零零的 `\r` 先不能动 —— 它可能是下一块开头的 `\n` 的另一半。
    // 现在就把 \r 当换行处理掉，等 \n 到了会多出一个空行，事件边界整个错位。
    const held = buffer.endsWith('\r') ? '\r' : ''
    const head = held ? buffer.slice(0, -1) : buffer
    const normalized = head.replace(/\r\n?/g, '\n')

    const messages: SseMessage[] = []
    let start = 0
    let boundary = normalized.indexOf('\n\n')

    while (boundary !== -1) {
      const message = parseBlock(normalized.slice(start, boundary))
      if (message) messages.push(message)

      start = boundary + 2
      boundary = normalized.indexOf('\n\n', start)
    }

    // 没消费完的部分留着，跟扣下的 \r 一起等下一块
    buffer = normalized.slice(start) + held

    return messages
  }
}

function parseBlock(block: string): SseMessage | null {
  let event: string | undefined
  const dataLines: string[] = []

  for (const line of block.split('\n')) {
    // 以冒号开头的是注释（SSE 用它做心跳保活），跳过
    if (line.startsWith(':')) continue

    if (line.startsWith('event:')) {
      event = line.slice('event:'.length).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).replace(/^ /, ''))
    }
    // 其余字段（id: / retry:）不用
  }

  if (dataLines.length === 0) return null
  return { event, data: dataLines.join('\n') }
}
