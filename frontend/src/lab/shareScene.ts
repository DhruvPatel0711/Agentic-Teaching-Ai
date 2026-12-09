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

/** The first real background colour behind an element (pages often paint the app shell, not the body). */
function solidBg(el: Element | null): string {
  for (let e = el; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor
    if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c
  }
  return '#ffffff'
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

/** The stage as it looks now, as SVG text, for saving or for a still picture. */
function stageSvg(root: ParentNode): { text: string; w: number; h: number } {
  const svg = (root.querySelector('svg.scene') ?? root.querySelector('.plot svg')) as SVGSVGElement | null // a scene, or a plot's drawing
  if (!svg) throw new Error('There is no drawing to save here.')
  const copy = svg.cloneNode(true) as SVGSVGElement
  inlineStyles(svg, copy)
  // layout size, not the on-screen box: a zoomed board scales the box but not the drawing
  const box = svg.getBoundingClientRect()
  const w = Math.round(svg.clientWidth || box.width), h = Math.round(svg.clientHeight || box.height)
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(w))
  copy.setAttribute('height', String(h))
  const bg = solidBg(svg)
  copy.insertBefore(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'rect'), {}), copy.firstChild)
  const rect = copy.firstChild as SVGRectElement
  const [vx, vy, vw, vh] = (svg.getAttribute('viewBox') ?? `0 0 ${w} ${h}`).split(/[\s,]+/).map(Number)
  rect.setAttribute('x', String(vx)); rect.setAttribute('y', String(vy)); rect.setAttribute('width', String(vw)); rect.setAttribute('height', String(vh)); rect.setAttribute('fill', bg)
  return { text: new XMLSerializer().serializeToString(copy), w, h }
}

async function rasterise(text: string, w: number, h: number, scale: number): Promise<HTMLCanvasElement> {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`
  await img.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(h * scale) })
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff' // JPEG has no transparency: never black
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** A still picture of the stage (JPEG data URL), used where a live player would be too heavy. */
export async function stageStill(root: ParentNode, scale = 1): Promise<string> {
  const { text, w, h } = stageSvg(root)
  return (await rasterise(text, w, h, scale)).toDataURL('image/jpeg', 0.85)
}

/** The stage as it looks now (same turn, zoom and revealed parts) as an SVG file or a 2x PNG. */
export async function downloadStagePicture(root: ParentNode, format: 'svg' | 'png', name: string): Promise<void> {
  const { text, w, h } = stageSvg(root)
  if (format === 'svg') return save(new Blob([text], { type: 'image/svg+xml' }), `${name}.svg`)
  const canvas = await rasterise(text, w, h, 2)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('Could not make the picture.')
  save(blob, `${name}.png`)
}
