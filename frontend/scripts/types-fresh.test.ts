// Not part of the app build (scripts/ is outside tsconfig): checks the committed generated
// types match what the generator would write now.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generate } from './gen-types.mjs'

test('the generated types are up to date with the schema', async () => {
  const onDisk = readFileSync(join(__dirname, '../src/engine/schema/types.generated.ts'), 'utf8')
  expect(onDisk).toBe(await generate())
})
