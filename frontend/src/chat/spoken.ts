/** Markdown to something a voice can read: no code, formulas, links or citation marks. */
export function spokenText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' (code omitted) ')
    .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, ' (formula) ')
    .replace(/\[(\d{1,2})\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>|~]/g, '')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}
