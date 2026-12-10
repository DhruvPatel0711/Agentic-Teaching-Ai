---
name: aurora
description: Teach with Aurora's MCP tools (draw_scene, get_template, calculate). Use when someone asks how something works, wants to understand a process, a system or a formula, or gives their own numbers (an SIP, a loan, a chance), and the aurora MCP server is connected. Picks the right kind of picture, writes a lesson that teaches, and checks understanding afterwards.
---

# Teaching with Aurora

Aurora draws what you explain and works out exact numbers. You decide what the learner should
see and understand; Aurora lays it out, draws it, speaks it and does the arithmetic.

## 1. Should you draw at all?

Draw when seeing it beats reading it:
- how something works, step by step (DNS, a heart, a compiler);
- parts and how they connect (a network, a cell, an ecosystem);
- numbers the learner will change (savings, loans, chances).

Do not draw a definition, a date, a yes or no, or an opinion. Answer in words.

## 2. Reuse before you draw

Call `list_visuals` with two or three words of the topic. If a drawing fits, use it:
`calculate` for new numbers on a calculator, `get_visual` then `draw_scene` to change one.

## 3. Pick the kind

| The question is about | Template | Looks like |
|---|---|---|
| computers, networks, software, machines passing things along | `lesson` (or `comparison` for two ways side by side) | 3D blocks, racks, disks, arrows |
| living things, the body, chemistry, weather, the earth, space | `process` | flat round figures with nature symbols |
| the learner's own numbers: money, rates, chances | `calculator` or `probability` | inputs, result cards, chart, table |
| a function to explore | `explorer` | a plot with inputs |
| an algorithm | `algorithm` | the algorithm run on real data |

Never draw servers for photosynthesis, and never a diagram when they gave you numbers.

## 4. Write a lesson that teaches (scenes and diagrams)

- **4 to 7 steps, one idea each.** Each step shows only what it talks about (`show`), points at it
  (`highlight`) and moves what moves (`flow`).
- **Narration in plain spoken sentences,** 1 to 3 per step, about what is on screen now: "The
  resolver asks a root server", not "Step 3". No lists, no symbols that read badly aloud.
- **Plain names,** the technical term in brackets once: "Glucose (sugar)".
- **Arrow labels of 1 to 4 words**: what travels ("water", "the address").
- **One `callout` for the key idea,** on the step where it lands.
- **Leave out positions.** Aurora lays the picture out and routes the arrows.
- The first step sets the scene; the last pulls it together.

## 5. Calculators: formulas, never numbers

- Every number the learner might change is an input with a control, started at the value they
  gave you. Every result is a formula (`role: "derived"`, `expression`), split into named steps
  (a monthly rate, a number of months, the final value).
- Result cards: money with `format: "money"` and a `currency`; chances with `format: "percent"`.
- Never work a result out yourself. Quote what `draw_scene` or `calculate` returns, word for word.

## 6. When `draw_scene` refuses

It lists each problem with its place and a fix. Fix exactly those and call it again. Do not
start over and do not give up after one refusal.

## 7. After drawing

1. In one or two sentences, say what the picture shows and one thing to try (press Play, change
   the years). Mention only what the result says the drawing has.
2. Give the link from the result for anyone who cannot see the picture in the chat.
3. Check understanding with one short question about the idea, not about the picture: "Why does
   the second lookup come back faster?" Answer their reply, then offer to go deeper or draw the
   next piece.
