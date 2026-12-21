/**
 * 把 demo/*.md 灌入知识库，供演示、截图和评测使用。
 *
 * 为什么单独写脚本而不是让人在 /docs 里手动粘贴：
 * - 固定文档 id（demo-<文件名>-doc）和切块 id（demo-<文件名>-<序号>），
 *   eval/cases.json 里的 goldChunkIds 才能长期有效；在页面手动入库会生成随机 id
 * - 可重复执行：先删掉上次 seed 的文档（级联删切块），再重新入库
 */
import 'dotenv/config'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { MAX_TITLE_CHARS } from '../src/lib/config'
import { prisma } from '../src/lib/db'
import { describeError } from '../src/lib/errors'
import { ingestDocument } from '../src/lib/rag/ingest'

const DEMO_DIR = path.resolve(process.cwd(), 'demo')

function titleFromMarkdown(text: string, fallback: string): string {
  const match = /^#\s+(.+)$/m.exec(text)
  return (match?.[1] ?? fallback).trim().slice(0, MAX_TITLE_CHARS)
}

async function main() {
  if (!process.env.ZHIPU_API_KEY) {
    throw new Error('缺少 ZHIPU_API_KEY（先在 .env 里填上）')
  }
  const files = (await readdir(DEMO_DIR)).filter((name) => name.endsWith('.md')).sort()
  if (files.length === 0) throw new Error(`demo/ 下没有 .md 文件：${DEMO_DIR}`)

  const docs = await Promise.all(
    files.map(async (file) => {
      const text = await readFile(path.join(DEMO_DIR, file), 'utf8')
      return {
        file,
        title: titleFromMarkdown(text, file.replace(/\.md$/, '')),
        prefix: `demo-${file.replace(/\.md$/, '')}`,
        text,
      }
    }),
  )

  await prisma.document.deleteMany({
    where: { id: { in: docs.map((doc) => `${doc.prefix}-doc`) } },
  })

  for (const doc of docs) {
    const created = await ingestDocument(
      { title: doc.title, text: doc.text, sourceType: 'upload', fileName: doc.file },
      { idPrefix: doc.prefix },
    )
    console.log(
      `[seed] ${doc.title}：${created.chunkCount} 块 · 文档 id=${created.id} · 切块 id=${doc.prefix}-0 … ${doc.prefix}-${created.chunkCount - 1}`,
    )
  }
  console.log(`[seed] 完成，共 ${docs.length} 篇示例文档`)
}

main()
  .catch((error) => {
    console.error(`[seed] 失败：${describeError(error)}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
