# Design systems reference — the big-six "aesthetics manual"

Source: X post by @jackluos3lpo (jackluos), 2026-12-22. Core idea: big
companies' "高级感" is a written, public, free spec — spacing scales,
grids, layout rules — not taste. Turn it into a Skill and feed it to
Codex / Claude / Antigravity. Distilled by Rumi 2026-12-23 from the
official docs linked in the post (5 of 6 fetched live; Apple HIG
layout page errored on fetch, link kept, content not invented).

## 1. Apple — Human Interface Guidelines, Layout

https://developer.apple.com/design/human-interface-guidelines/layout

- 8pt grid; safe areas respected on every edge; content first.
- (Fetch failed 2026-12-23 — verify the page before quoting specifics.)

## 2. Google — Material Design 3, canonical layouts

https://m3.material.io/foundations/layout/canonical-examples/overview

- Scaffold = bar + rail + pane regions.
- Three canonical layouts, each in compact / medium / expanded:
  - **Feed**: cards in a configurable grid, quick scan of lots of content.
  - **List-detail**: two side-by-side panes (list + selected item's detail).
  - **Supporting pane**: primary ~2/3 + secondary panel (e.g. lessons list).
- Layering (levitate): float a pane above content for a focused task
  (basket, reply to comments, create event).

## 3. Microsoft — Fluent 2, Layout

https://fluent2.microsoft.design/layout

- **4px base unit** spacing ramp. Tokens: sizeNone 0, size20 2, size40 4,
  size60 6, size80 8, size100 10, size120 12, size160 16, size200 20,
  size240 24, size280 28, size320 32, size360 36, size400 40, size480 48,
  size520 52, size560 56. (2/6/10 exist only to align icons to the 4px grid.)
- Grid: 12 columns; gutters are multiples of the base unit and may change
  per breakpoint; margins fixed or percentage-based.
- Breakpoints: small <479, medium <639, large <1023, x-large >1024,
  xx-large >1366, xxx-large 1920+.
- Responsive techniques: reposition, resize, reflow, show/hide,
  re-architect (fork/collapse, progressive disclosure per size).
- Touch targets: iOS/Web 44×44, Android 48×48.
- Spacing creates grouping without divider lines; more space = more focus.

## 4. IBM — Carbon, Spacing

https://carbondesignsystem.com/building-blocks/foundations/spacing/overview

- Scale **2–160px**, multiples of 2/4/8: $spacing-01 2, -02 4, -03 8,
  -04 12, -05 16, -06 24, -07 32, -08 40, -09 48, -10 64, -11 80,
  -12 96, -13 160.
- Stack component: layout responsibility belongs to parents; components
  carry no margin.
- Tokens do not change per breakpoint; jump steps at breakpoints instead
  (e.g. padding-right $spacing-05 at 1440px, $spacing-03 at 768px).

## 5. Atlassian — Spacing

https://atlassian.design/foundations/spacing/

- **8px base unit** (`space.100`). Tokens: space.0 0, .025 2, .050 4,
  .075 6, .100 8, .150 12, .200 16, .250 20, .300 24, .400 32,
  .500 40, .600 48, .800 64, .1000 80; negatives -2 to -32.
- Ranges: small 0–8 (icon/text gaps, small-component padding),
  medium 12–24 (button padding, card internals), large 32–80 (page level).
- Principles: proximity = relationship; similarity of spacing = similarity
  of importance; scale + whitespace rank elements; consistent spacing
  creates visual rhythm; optical adjustment (small nudges off the scale,
  by eye) is expected for balance.

## 6. Ant Design — Layout

https://ant.design/docs/spec/layout/

- "Beauty of order" (Le Corbusier). Design board unified at **1440**.
- **8px grid unit**; **24-column grid** with fixed gutter (columns flex,
  gutter stays).
- Two adaptations: left-right (fixed nav, fluid work area) and
  top-bottom (fixed side margins, fluid center).
- Dev handoff rules: define dynamic areas; always even numbers; deliver
  gutter/column numbers; define blocks by start/end column.
- Common scales = multiples of 8, extracted from practice.
- "Inspiration, but not limitation."

## Shared rules (all six agree — use these as the checklist)

1. **Proximity = relationship.** Close = related; more space = weaker
   relation. Same spacing pattern = equal weight.
2. **Whitespace = hierarchy.** More space around an element = more
   important. Dense everywhere = disorienting. Space groups content
   without divider lines.
3. **Use a scale, not free numbers.** Pick one base unit (4px or 8px)
   and use only its multiples. Never invent a 13px or 21px gap.
4. **Grid before decoration.** Columns / gutters / margins first;
   decoration second. 12 columns default, 24 for finer control.
5. **Responsive = reposition / resize / reflow / show-hide**, at named
   breakpoints — not a separate design.
6. **Optical adjustment is allowed.** After the scale, nudge by eye for
   visual balance; the scale is a tool, not a religion.

## How to use on campus-agent

- campus-agent's visual identity is 纸墨风 (rice-paper background,
  ink-black primary, vermilion seal-red, Ma Shan Zheng display type).
  These systems supply the **spatial discipline**; they do not replace
  the identity.
- Screenshot widths 1440 / 540 already match Ant's 1440 board and the
  Fluent breakpoints — keep them.
- Bento components (Day 10) and any new page: lay them on a 12-column
  grid with gaps from the 4px or 8px ramp; audit existing gaps against
  the Fluent / Carbon / Atlassian scales before adding new ones.
- When a layout choice is disputed, cite the system and the rule number
  above instead of arguing taste.
