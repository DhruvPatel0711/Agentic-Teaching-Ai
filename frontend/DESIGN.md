# Design

The look of the Tutor in one place. Tokens live in `src/design/tokens.css`; components use
`var(--name)` and never raw colours. If a colour you need is missing, add a token first.

## Themes
Light is the default look; dark follows the system, or the learner's choice in the sidebar (stored in the browser, `data-theme` on `<html>`). Both are defined in `src/design/tokens.css` with the same names, so components never know which is active. Contrast is checked in both themes by the axe sweep in `e2e/app.spec.ts`.

## Principles
1. **Calm and readable.** Monochrome greys, dark ink, one orange accent. The lesson is the star.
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
Instrument Sans (variable, self-hosted) for the interface; Newsreader only for the large page headlines (home, profile, gallery, lab), weight 400. Body 15 px on a 1.5 line, weights 400 and 500 only: hierarchy comes from size and colour, never from bold. Three text roles: `--ink`, `--ink-2`, `--muted` (muted is at least 4.5:1 on every surface, light and dark). Labels are sentence case, no uppercase tracking. Numbers use tabular figures.

## Shape and space
Radius: `--radius-sm` 6 (keycaps, tags), `--radius-md` 8 (inputs, buttons, rows), `--radius-lg` 12 (cards, scenes), `--radius-xl` 16 (the message box, the home preview). An inner radius is the outer one minus the padding between them (the 16 px message box holds 8 px buttons). Pills only for status dots.
Space steps: 4, 8, 12, 16, 24 (`--space-1` to `--space-5`).

## Patterns
- **Every asynchronous view has four states:** loading, empty (say what to do next), error (plain words, one action), result.
- **Lessons:** scene on top, narration and step buttons beside or below, metric cards under. The current step is `aria-current="step"`.
- **Chat:** user bubble tinted with `--accent-tint`; assistant text on the page; tools' activity folded into one line.
- **Cards for tool results** (quiz question, grade) use `--surface` with a `--line` border and a status chip.

## Quiet chrome, rich moments
The frame (sidebar, rows, buttons, borders) uses a true grey ramp (no tint), hairlines at 12% of the ink colour, and one orange accent (`#c2410c` light, `#fb8c4a` dark) for the primary action, selection, focus and the thing being learned. Nothing else in the chrome is coloured; status colours appear only with a word or symbol, and scene tones only inside drawings. Colour and detail go into the visual the tutor draws: on the home screen a working graph, in chat the scene, plot, bars or graph. Hover is a surface step, never movement; the only motion is a quick press and the typing dots.

## Not allowed
Purple gradients, glass blur, glow effects, colour-only status, text under 12 px, motion that cannot be turned off.
