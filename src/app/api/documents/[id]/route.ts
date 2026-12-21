import { NextResponse } from 'next/server'
import { denyUnauthorized } from '@/lib/auth-guard'
import { prisma } from '@/lib/db'
import { describeError } from '@/lib/errors'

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

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = denyUnauthorized(request)
  if (denied) return denied

  const { id } = await params
  try {
    const document = await prisma.document.findUnique({ where: { id }, select: documentSelect })
    if (!document) return NextResponse.json({ error: '文档不存在' }, { status: 404 })
    return NextResponse.json({ document })
  } catch (error) {
    return NextResponse.json({ error: `读取文档失败：${describeError(error)}` }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = denyUnauthorized(request)
  if (denied) return denied

  const { id } = await params
  try {
    // 数据库外键 onDelete: Cascade，删 Document 会连带删掉它的 Chunk
    const result = await prisma.document.deleteMany({ where: { id } })
    if (result.count === 0) return NextResponse.json({ error: '文档不存在' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json({ error: `删除文档失败：${describeError(error)}` }, { status: 500 })
  }
}
