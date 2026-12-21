/**
 * 展示用：入库时每块正文前面会拼上 `headingPath\n\n`（方便它脱离全文仍能独立检索）。
 * 页面卡片上方已经单独显示了 headingPath，这里把正文里重复的前缀去掉。
 * 只影响展示，不改库里的内容，也不改送给模型的资料。
 */
export function stripChunkHeadingPrefix(content: string, headingPath: string): string {
  if (!headingPath) return content
  const sep = content.indexOf('\n\n')
  if (sep === -1) return content
  const firstLine = content.slice(0, sep)
  const isHeadingPrefix =
    firstLine === headingPath ||
    (firstLine.endsWith('…') && headingPath.startsWith(firstLine.slice(0, -1)))
  return isHeadingPrefix ? content.slice(sep + 2) : content
}
