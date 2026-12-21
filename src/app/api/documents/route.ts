import { NextResponse } from 'next/server'
import { denyUnauthorized } from '@/lib/auth-guard'
import { prisma } from '@/lib/db'
import { describeError } from '@/lib/errors'
import { IngestError, ingestDocument, ingestSchema } from '@/lib/rag/ingest'

// 入库要调多次 embedding，给足时间（Vercel 函数上限按配置走，60s 足够 120 块）
export const maxDuration = 60

const documentSelect = {
  id: true,
  title: true,
  sourceType: true,
  fileName: true,
  charCount: true,
  chunkCount: true,
  embeddingModel: true,
  embeddingDimensions: true,
  createdAt: true,
} as const

export async function GET(request: Request) {
  const denied = denyUnauthorized(request)
  if (denied) return denied

  try {
    const documents = await prisma.document.findMany({
      orderBy: { createdAt: 'desc' },
      select: documentSelect,
    })
    return NextResponse.json({ documents })
  } catch (error) {
    return NextResponse.json(
      { error: `读取文档列表失败：${describeError(error)}` },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  const denied = denyUnauthorized(request)
  if (denied) return denied

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '请求体必须是合法 JSON' }, { status: 400 })
  }

  const parsed = ingestSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    // 文档过长按 413 返回（语义是「内容太大」），其余校验错误 400
    const tooLarge = issue?.code === 'too_big' && issue.path.includes('text')
    return NextResponse.json(
      { error: issue?.message ?? '请求参数不合法' },
      { status: tooLarge ? 413 : 400 },
    )
  }

  try {
    const document = await ingestDocument(parsed.data)
    return NextResponse.json({ document }, { status: 201 })
  } catch (error) {
    if (error instanceof IngestError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: `入库失败：${describeError(error)}` }, { status: 500 })
  }
}
