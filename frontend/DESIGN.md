# Design

The look of the Tutor in one place. Tokens live in `src/design/tokens.css`; components use
`var(--name)` and never raw colours. If a colour you need is missing, add a token first.

## Themes
Light is the default look; dark follows the system, or the learner's choice in the sidebar (stored in the browser, `data-theme` on `<html>`). Both are defined in `src/design/tokens.css` with the same names, so components never know which is active. Dark contrast measured: ink on background 14.3, muted 6.8, accent 8.1, each status colour at least 5.4 on its tint.

## Principles
1. **Calm and readable.** A warm paper background, dark ink, one green accent. The lesson is the star.
2. **Meaning never by colour alone.** Every status has a word or a symbol next to its colour (`✓ Healthy`, `⚠ Busy`, `✕ Overloaded`).
3. **Motion explains, never decorates.** Packets show where things go; `prefers-reduced-motion` turns them off and the meaning stays in text.
4. **Keyboard first.** Every control is reachable and shows a visible focus ring (`--focus-ring`).

## Colour
| Token | Use |
|---|---|
| `--bg`, `--panel`, `--surface`, `--scene-bg` | page, sidebar and cards, white inputs, drawing area |
| `--ink`, `--muted` | text, secondary text |
| `--line`, `--line-soft` | borders, grid lines |
| `--accent`, `--accent-tint`, `--accent-soft`, `--accent-mid` | the one accent and its tints (user bubble, selected, step dots) |
| `--success` `--information` `--warning` `--critical` `--neutral` (+ `-bg`) | status: strong colour for text and border, `-bg` for fills |
| `--stroke`, `--block-*`, `--machine-*`, `--track`, `--axis` | scene drawing |
| `--mark-bg`, `--mark-line` | the cited passage highlight |

Status pairs are used by metric cards, gauges and chips, always with the rating word.
Contrast (WCAG ratios, measured): `--ink` on `--bg` 16.1; `--muted` on `--bg` 5.4 and on `--panel` 4.9; every status colour on its `-bg` is at least 4.5 (success 4.5, information 4.6, warning 5.0, critical 5.5, neutral 4.8).

## Type
System UI stack. Body 16 px, line height 1.5. Chat answers use the same size; headings in lessons use the step title style (600 weight). Numbers in metric cards are larger (about 28 px) with the unit small beside them.

## Shape and space
Radius: `--radius-sm` 6 (chips, code), `--radius-md` 8 (inputs, buttons), `--radius-lg` 10 (cards, scene), `--radius-pill` (badges).
Space steps: 4, 8, 12, 16, 24 (`--space-1` to `--space-5`).

## Patterns
- **Every asynchronous view has four states:** loading, empty (say what to do next), error (plain words, one action), result.
- **Lessons:** scene on top, narration and step buttons beside or below, metric cards under. The current step is `aria-current="step"`.
- **Chat:** user bubble tinted with `--accent-tint`; assistant text on the page; tools' activity folded into one line.
- **Cards for tool results** (quiz question, grade) use `--surface` with a `--line` border and a status chip.

## Not allowed
Purple gradients, glass blur, glow effects, colour-only status, text under 12 px, motion that cannot be turned off.
