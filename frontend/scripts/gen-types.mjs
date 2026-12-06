// Generates src/engine/schema/types.generated.ts from scene.schema.json.
// Run: npm run schema:types. A test fails if the committed file is out of date.
import { compile } from 'json-schema-to-typescript'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'engine', 'schema')

export async function generate() {
  const schema = JSON.parse(readFileSync(join(dir, 'scene.schema.json'), 'utf8'))
  return compile(schema, 'Scene', {
    bannerComment:
      '/* Generated from scene.schema.json by scripts/gen-types.mjs. Do not edit; run npm run schema:types. */',
    unreachableDefinitions: true,
    ignoreMinAndMaxItems: true,
    additionalProperties: false,
    format: false,
    style: { singleQuote: true, semi: false, printWidth: 100 },
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(dir, 'types.generated.ts'), await generate())
  console.log('wrote src/engine/schema/types.generated.ts')
}
