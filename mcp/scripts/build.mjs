// Builds dist/: server.js (the server, the app's scene checker and the templates in one file),
// share.html (the player a saved diagram opens in) and view.html (the player shown inside a chat).
// Both pages are single files with styles and fonts inlined, so nothing loads from the network.
import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

mkdirSync('dist', { recursive: true })
const app = resolve('../frontend/src/share')

async function page(entry, name, dataId) {
  const out = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    outdir: 'dist',
    format: 'iife',
    target: 'es2022',
    jsx: 'automatic',
    loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
    nodePaths: [resolve('node_modules')], // the in-chat player's MCP Apps package lives here
    logLevel: 'warning',
  })
  const file = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? ''
  const js = file('.js').replaceAll('</script', '<\/script')
  // the saved page also carries the narration spoken in Aurora's voice (filled in by the server)
  const data = dataId ? `<script type="application/json" id="${dataId}">__TUTOR_PAYLOAD__</script>\n<script type="application/json" id="voice-data">__AURORA_VOICE__</script>\n` : ''
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${dataId ? '__TUTOR_TITLE__' : 'Aurora'}</title>
<style>${file('.css')}</style>
</head>
<body>
<div id="root"></div>
${data}<script>${js}</script>
</body>
</html>
`
  writeFileSync(`dist/${name}`, html)
  console.log(`dist/${name} ${(html.length / 1024).toFixed(0)} KB`)
}

await page(`${app}/main.tsx`, 'share.html', 'scene-data')
await page(`${app}/mcp-view.tsx`, 'view.html', null)
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'dist/server.js',
  // the voice model's runtime has native parts and LGPL code: installed beside the server, not bundled
  external: ['kokoro-js', '@huggingface/transformers', '@breezystack/lamejs'],
  banner: { js: '#!/usr/bin/env node\nimport { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  logLevel: 'warning',
})
console.log('dist/server.js')
