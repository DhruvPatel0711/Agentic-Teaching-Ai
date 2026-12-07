import type { Scene } from '../engine/schema/types.generated'

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** The scene as one HTML page that opens offline: the player, the styles and the scene in a single file. */
export async function downloadSharePage(scene: Scene): Promise<void> {
  const r = await fetch('/api/scenes/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scene }) })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? `share failed (${r.status})`)
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'scene.html'
  save(await r.blob(), name)
}

const STYLE_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'display', 'visibility']

/** Copy what the page's stylesheet decided onto each element, so the picture looks the same on its own. */
function inlineStyles(source: Element, copy: Element) {
  const computed = getComputedStyle(source)
  const style = STYLE_PROPS.map((p) => `${p}:${computed.getPropertyValue(p)}`).join(';')
  copy.setAttribute('style', style)
  copy.removeAttribute('class')
  Array.from(source.children).forEach((child, i) => copy.children[i] && inlineStyles(child, copy.children[i]))
}

/** The stage as it looks now (same turn, zoom and revealed parts) as an SVG file or a 2x PNG. */
export async function downloadStagePicture(root: ParentNode, format: 'svg' | 'png', name: string): Promise<void> {
  const svg = root.querySelector('svg.scene') as SVGSVGElement | null
  if (!svg) throw new Error('There is no drawing to save here.')
  const copy = svg.cloneNode(true) as SVGSVGElement
  inlineStyles(svg, copy)
  const box = svg.getBoundingClientRect()
  const w = Math.round(box.width), h = Math.round(box.height)
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(w))
  copy.setAttribute('height', String(h))
  const bg = getComputedStyle(svg.parentElement ?? svg).backgroundColor
  copy.insertBefore(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'rect'), {}), copy.firstChild)
  const rect = copy.firstChild as SVGRectElement
  rect.setAttribute('width', '100%'); rect.setAttribute('height', '100%'); rect.setAttribute('fill', bg === 'rgba(0, 0, 0, 0)' ? '#ffffff' : bg)
  const text = new XMLSerializer().serializeToString(copy)
  if (format === 'svg') return save(new Blob([text], { type: 'image/svg+xml' }), `${name}.svg`)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`
  await img.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: w * 2, height: h * 2 })
  canvas.getContext('2d')!.drawImage(img, 0, 0, w * 2, h * 2)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('Could not make the picture.')
  save(blob, `${name}.png`)
}
