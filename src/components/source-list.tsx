import { stripChunkHeadingPrefix } from '@/lib/rag/display'
import type { RetrievedSource } from '@/lib/rag/sources'

interface SourceListProps {
  sources: RetrievedSource[]
  activeSource: number | null
  hasTurn: boolean
}

function displayContent(source: RetrievedSource): string {
  return stripChunkHeadingPrefix(source.content, source.headingPath)
}

/**
 * headingPath 以文档标题开头（如「文档标题 > 小节」）时，标题行已经显示过文档标题，
 * 这里只留下小节路径；没有小节就返回 null，避免同一条出处里标题出现两遍。
 */
function subHeading(source: RetrievedSource): string | null {
  if (!source.headingPath) return null
  const prefix = `${source.documentTitle} > `
  const path = source.headingPath.startsWith(prefix)
    ? source.headingPath.slice(prefix.length)
    : source.headingPath
  if (!path || path === source.documentTitle) return null
  return path
}

/**
 * 右侧（移动端在回答下方）的出处栏。
 * 编号与回答里的 [n] 一一对应；被点击的出处加朱红边框高亮。
 */
export function SourceList({ sources, activeSource, hasTurn }: SourceListProps) {
  return (
    <aside aria-label="检索来源" className="lg:sticky lg:top-20">
      <div className="flex items-baseline justify-between border-b border-rule pb-2">
        <h2 className="serif-zh text-lg text-ink">出处</h2>
        <span className="num text-xs text-muted">
          {hasTurn ? `${sources.length} 条` : '待检索'}
        </span>
      </div>

      {!hasTurn ? (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          提问后，命中的原文片段会按引用编号列在这里。回答里的 [n] 可以点击，跳到对应的出处。
        </p>
      ) : sources.length === 0 ? (
        <p className="mt-4 rounded-xs border border-dashed border-rule px-4 py-6 text-sm leading-relaxed text-muted">
          这一轮没有检索到来源。
        </p>
      ) : (
        <ol className="mt-4 flex flex-col gap-3">
          {sources.map((source) => {
            const active = activeSource === source.n
            return (
              <li
                key={source.id}
                id={`source-${source.n}`}
                className={`scroll-mt-24 rounded-xs border bg-sheet p-4 transition-colors ${
                  active ? 'border-vermilion' : 'border-rule'
                }`}
              >
                <div className="flex items-baseline gap-2">
                  <span
                    className={`num inline-flex shrink-0 items-center rounded-xs border px-1 py-px text-[11px] leading-[1.3] ${
                      active
                        ? 'border-vermilion bg-vermilion text-sheet'
                        : 'border-vermilion/30 bg-vermilion-soft text-vermilion'
                    }`}
                  >
                    [{source.n}]
                  </span>
                  <span
                    className="min-w-0 flex-1 truncate text-sm font-medium text-ink"
                    title={source.documentTitle}
                  >
                    {source.documentTitle}
                  </span>
                  <span className="num shrink-0 text-[11px] text-muted">
                    相似度 {source.score.toFixed(2)}
                  </span>
                </div>
                {subHeading(source) ? (
                  <p className="mt-1 text-xs leading-relaxed text-muted">{subHeading(source)}</p>
                ) : null}
                <p className="mt-2 text-[13px] leading-6 break-words whitespace-pre-wrap text-ink-soft">
                  {displayContent(source)}
                </p>
              </li>
            )
          })}
        </ol>
      )}
    </aside>
  )
}
