// Turn [1], [2][3] in a RAG answer into links that open the cited passage.
// Only numbers that match a real source become links, and code is never touched.
export function linkCitations(text: string, sourceCount: number): string {
  if (sourceCount < 1) return text
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(/\[(\d{1,2})\](?!\()/g, (whole, n: string) =>
            Number(n) >= 1 && Number(n) <= sourceCount ? `[${n}](#cite-${n})` : whole,
          ),
    )
    .join('')
}
