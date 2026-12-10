// The program npx and Claude start: Aurora's server over stdin and stdout.
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { createServer } from './server'

await createServer().connect(new StdioServerTransport())
