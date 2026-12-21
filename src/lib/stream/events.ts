/**
 * /api/chat 的 SSE 事件数据格式（服务端编码、客户端解码共用同一套类型）。
 *
 * 事件顺序：retrieval → delta* → done；开流后出错则发 error 替换 done。
 */

import type { CitationValidation } from '../rag/citations'
import type { RetrievedSource } from '../rag/sources'

export interface ChatRetrievalData {
  chunks: RetrievedSource[]
}

export interface ChatDeltaData {
  text: string
}

export interface ChatDoneData {
  text: string
  citations: CitationValidation
  usage: {
    inputTokens: number
    outputTokens: number
  }
  finishReason: string
}

export interface ChatErrorData {
  message: string
}

export type ChatEventMap = {
  retrieval: ChatRetrievalData
  delta: ChatDeltaData
  done: ChatDoneData
  error: ChatErrorData
}
