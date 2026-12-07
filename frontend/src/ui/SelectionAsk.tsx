import { MessageSquarePlus } from 'lucide-react'
import { useEffect, useState } from 'react'

const MAX_QUOTE = 2000

/** The text selected inside an element marked data-askable, if any, with where it sits on screen. */
function askableSelection(): { text: string; rect: DOMRect; host: HTMLElement } | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const text = sel.toString().trim()
  if (text.length < 2) return null
  const range = sel.getRangeAt(0)
  const node = range.commonAncestorContainer
  const el = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) as HTMLElement | null
  const host = el?.closest<HTMLElement>('[data-askable]')
  if (!host) return null
  const rect = range.getBoundingClientRect()
  if (!rect.width && !rect.height) return null
  return { text: text.slice(0, MAX_QUOTE), rect, host }
}

/**
 * Select text in an answer, a note or a card, and a small "Ask about this" button appears above it.
 * One click hands the quote (and the element it came from) to the prompt.
 */
export function SelectionAsk({ onAsk }: { onAsk: (quote: string, host: HTMLElement) => void }) {
  const [found, setFound] = useState<ReturnType<typeof askableSelection>>(null)
  useEffect(() => {
    const check = () => window.setTimeout(() => setFound(askableSelection()), 0)
    const clear = () => { if (!window.getSelection()?.toString().trim()) setFound(null) }
    document.addEventListener('pointerup', check)
    document.addEventListener('keyup', check)
    document.addEventListener('selectionchange', clear)
    window.addEventListener('scroll', () => setFound(null), true)
    return () => {
      document.removeEventListener('pointerup', check)
      document.removeEventListener('keyup', check)
      document.removeEventListener('selectionchange', clear)
    }
  }, [])
  if (!found) return null
  const top = Math.max(8, found.rect.top - 40)
  const left = Math.min(window.innerWidth - 170, Math.max(8, found.rect.left + found.rect.width / 2 - 80))
  return (
    <button
      type="button"
      className="selection-ask"
      style={{ top, left }}
      // keep the selection alive while the button is pressed
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onAsk(found.text, found.host)
        window.getSelection()?.removeAllRanges()
        setFound(null)
      }}
    >
      <MessageSquarePlus size={14} aria-hidden="true" /> Ask about this
    </button>
  )
}

/** The quote as it goes into a message: markdown quote lines, then the learner's own words. */
export function withQuote(quote: string, text: string): string {
  const quoted = quote.split('\n').map((l) => `> ${l}`).join('\n')
  return text.trim() ? `${quoted}\n\n${text.trim()}` : quoted
}
