import 'highlight.js/styles/github.css'
import 'katex/dist/katex.min.css'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { linkCitations } from './cite'
import { normalizeMath } from './math'
import type { Source } from './socket'

type Props = { text: string; sources?: Source[] | null; onCite?: (source: Source) => void }

export function Markdown({ text, sources, onCite }: Props) {
  const count = sources?.length ?? 0
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex, rehypeHighlight]}
      components={{
        a({ href, children }) {
          const n = href?.startsWith('#cite-') ? Number(href.slice(6)) : null
          const source = n === null ? undefined : sources?.find((s) => s.n === n)
          if (source) {
            return (
              <button
                type="button"
                className="cite"
                onClick={() => onCite?.(source)}
                aria-label={`Source ${source.n}: ${source.title}`}
              >
                {children}
              </button>
            )
          }
          return (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          )
        },
      }}
    >
      {linkCitations(normalizeMath(text), count)}
    </ReactMarkdown>
  )
}
