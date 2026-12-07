// Builds dist-share/share.html: the player, its styles and fonts inlined, with a marker where a
// scene is put. The backend fills the marker, so one file can be sent to anyone and opened offline.
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

mkdirSync('dist-share', { recursive: true })

async function page(entry, name, dataId) {
const out = await build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  write: false,
  outdir: 'dist-share',
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
})
const file = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? ''
const js = file('.js').replaceAll('</script', '<\/script')
const css = file('.css')
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__TUTOR_TITLE__</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script type="application/json" id="${dataId}">__TUTOR_PAYLOAD__</script>
<script>${js}</script>
</body>
</html>
`
writeFileSync(`dist-share/${name}`, html)
console.log(`dist-share/${name} ${(html.length / 1024).toFixed(0)} KB`)
}

await page('src/share/main.tsx', 'share.html', 'scene-data')
await page('src/share/board.tsx', 'board.html', 'board-data')
