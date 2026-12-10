# aurora-mcp

An MCP server that lets Claude (or any MCP client) teach with pictures and exact numbers, using
[Aurora](https://github.com/DhruvPatel0711/Aurora)'s engine. Needs only Node 20+.

- **Scenes**: computer systems in steps (DNS, a CDN, microservices), laid out automatically.
- **Diagrams**: natural processes as flat pictures (photosynthesis, the water cycle, the heart).
- **Calculators**: the learner's numbers in, exact results out (SIP, EMI, probability). Claude
  writes formulas; the engine does the arithmetic, and the results also come back as text.

Each drawing plays inside the chat where the chat supports MCP Apps (Claude Desktop, claude.ai),
and is saved as one HTML file in `~/Aurora/visuals` that opens in any browser, offline. Lessons
speak in Aurora's voice (Kokoro), made once when drawn and kept in the file.

## Use it

Claude Code:

```sh
claude mcp add aurora --scope user -- npx -y aurora-mcp
```

Claude Desktop (`claude_desktop_config.json`):

```json
{ "mcpServers": { "aurora": { "command": "npx", "args": ["-y", "aurora-mcp"] } } }
```

## Tools

| Tool | What it does |
|---|---|
| `get_template` | a working example: `lesson`, `comparison`, `process`, `explorer`, `algorithm`, `calculator`, `probability` |
| `draw_scene` | check a scene, play it in the chat, save it as a file; calculators answer in words too |
| `calculate` | a saved calculator's exact results for new numbers, without drawing |
| `list_visuals`, `get_visual` | find a saved drawing, open it to change it |

## Skill

`skill/aurora/SKILL.md` teaches Claude to use these tools well: when to draw, which kind, how to
write a lesson that teaches, and to check understanding afterwards. For Claude Code, copy it to
`~/.claude/skills/aurora/SKILL.md`.

## Settings

`AURORA_HOME` (default `~/Aurora`): drawings, the voice model (about 330 MB, downloaded once) and
the call log `logs/mcp-calls.jsonl`. `AURORA_VOICE=off` for silent lessons. `AURORA_MCP_LOG=off`
turns the log off. `AURORA_API_URL` points at a running Aurora app to also save drawings there.

MIT licence.
