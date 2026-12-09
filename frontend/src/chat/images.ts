export type Attached = { mime: string; data: string; url: string; marks?: string } // marks: what was drawn on it
export const MAX_PICTURES = 3

/** A picture shrunk to at most 1280 px on its long side and re-saved as JPEG, so a phone photo stays well under the size limit. */
export async function shrink(file: File): Promise<Attached> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Pictures must be jpeg, png or webp.')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // transparent PNGs would turn black as JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/jpeg', 0.82)
  return { mime: 'image/jpeg', data: url.slice(url.indexOf(',') + 1), url }
}
