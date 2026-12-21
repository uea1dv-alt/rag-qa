'use client'

import { splitCitationSegments } from '@/lib/rag/citations'

interface AnswerBodyProps {
  text: string
  sourceCount: number
  activeSource: number | null
  streaming: boolean
  onCitationClick: (n: number) => void
}

/**
 * 回答正文：纯文本分段，只把合法的 [n] 渲染成可点击的朱红批注芯片。
 * 不解析 Markdown / HTML —— 模型输出不会被当成标记执行，天然避开 XSS。
 */
export function AnswerBody({
  text,
  sourceCount,
  activeSource,
  streaming,
  onCitationClick,
}: AnswerBodyProps) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)

  if (paragraphs.length === 0) return null

  return (
    <div className="text-[15px] leading-7 break-words text-ink">
      {paragraphs.map((paragraph, paragraphIndex) => {
        const segments = splitCitationSegments(paragraph, sourceCount)
        const isLast = paragraphIndex === paragraphs.length - 1
        return (
          <p
            key={paragraphIndex}
            className={
              paragraphIndex === 0
                ? 'whitespace-pre-wrap'
                : 'mt-4 whitespace-pre-wrap'
            }
          >
            {segments.map((segment, segmentIndex) =>
              segment.type === 'text' ? (
                <span key={segmentIndex}>{segment.text}</span>
              ) : (
                <button
                  key={segmentIndex}
                  type="button"
                  onClick={() => onCitationClick(segment.n)}
                  aria-label={`查看来源 ${segment.n}`}
                  aria-pressed={activeSource === segment.n}
                  className={`num mx-0.5 inline-flex translate-y-[-0.08em] items-center rounded-xs border px-1 py-px text-[11px] leading-[1.3] transition-colors ${
                    activeSource === segment.n
                      ? 'border-vermilion bg-vermilion text-sheet'
                      : 'border-vermilion/30 bg-vermilion-soft text-vermilion hover:border-vermilion hover:bg-vermilion hover:text-sheet'
                  }`}
                >
                  [{segment.n}]
                </button>
              ),
            )}
            {isLast && streaming ? (
              <span
                aria-hidden
                className="ml-1 inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-vermilion"
              />
            ) : null}
          </p>
        )
      })}
    </div>
  )
}
