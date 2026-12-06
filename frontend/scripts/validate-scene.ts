// Command-line scene checker. The Python backend runs this so it applies exactly the same
// rules as the browser (one implementation, not two).
//
//   echo '{...scene json...}' | node dist-validator/validate-scene.mjs
//
// Reads a scene (JSON text) from standard input and prints one JSON line:
//   { "ok": true|false, "issues": [ { code, severity, message, path, targetId?, suggestion? } ] }
// The exit code is 0 whenever the check ran, even if the scene is invalid; it is non-zero
// only if this program itself failed.
import { validateScene } from '../src/engine/validate/validate'

const chunks: Buffer[] = []
for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
const result = validateScene(Buffer.concat(chunks).toString('utf8'))
process.stdout.write(JSON.stringify({ ok: result.ok, issues: result.issues }) + '\n')
