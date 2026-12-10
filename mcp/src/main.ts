// The program npx and Claude start: Aurora's server over stdin and stdout.
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { join } from 'node:path'
import { createServer, settings } from './server'
import { warm } from './voice'

const s = settings()
await createServer(s).connect(new StdioServerTransport())
// load the voice now, so the first drawing need not wait for it (unless an Aurora app speaks for us)
if (s.voice && !s.api) void warm(join(s.home, 'models')).catch(() => {})
