import { NextResponse } from 'next/server'
import { denyUnauthorized } from '@/lib/auth-guard'
import { prisma } from '@/lib/db'
import { describeError } from '@/lib/errors'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = denyUnauthorized(request)
  if (denied) return denied

  const { id } = await params
  try {
    const document = await prisma.document.findUnique({
      where: { id },
      select: { id: true, title: true },
    })
    if (!document) return NextResponse.json({ error: '文档不存在' }, { status: 404 })

    // 明确 select 字段：绝不把 embedding 列带出来
    const chunks = await prisma.chunk.findMany({
      where: { documentId: id },
      orderBy: { chunkIndex: 'asc' },
      select: { id: true, chunkIndex: true, headingPath: true, content: true },
    })
    return NextResponse.json({ document, chunks })
  } catch (error) {
    return NextResponse.json({ error: `读取切块失败：${describeError(error)}` }, { status: 500 })
  }
}
