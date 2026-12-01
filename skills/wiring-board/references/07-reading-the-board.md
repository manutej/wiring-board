# 07 · Reading, customising and sharing the board

This page covers the interactive HTML board. The same board also renders as GitHub Markdown with
Mermaid, plain Mermaid and SARIF, for PRs, job summaries, Copilot Chat and code scanning: see `11-views.md`.

`wb render board.json --out wiring-board.html` (or `wb all`) writes one self-contained HTML file: no
network, no fonts, no libraries. It works offline, in light and dark mode, with keyboard and screen
readers, and on a phone (the map scrolls sideways, the panel moves below it).

## Sections and the question each answers

| # | section | question |
|---|---|---|
| — | stat strip | How big is the surface, how much is unjoined, how many verified findings? (all derived) |
| 1 | wiring map | Where is this name restated? One box per layer, one dot per name. Click a dot: lines to its partners within two hops, and a panel with anchors, docs cells, unresolved notes and findings. Search finds names on any layer. |
| 2 | file-system tree | Where does each name live on disk? Per file: names per layer, worst finding, unresolved count, imports / imported-by. Click a file to light its names on the map. |
| 3 | breaks a user hits | For each P1: what one side sends next to what the other reads, verbatim. |
| 4 | names per layer | Bars on one scale, and under each, what each join from that layer matched and missed. Not a funnel. |
| 5 | glue matrix | What keeps each pair in sync, sorted by findings explained. |
| 6 | heatmap | Findings by dimension × severity; click to filter. |
| 7 | findings | Filter by kind, severity, verdict, text; ids from anywhere jump here; each finding links back to its dots. |
| 8 | can we be sure? | What the method sees, what it cannot, how findings were confirmed, every join on the board. |

Dot encoding: filled = has a partner; hollow = no partner anywhere; red ring = named in a P1, amber = P2;
dashed box = documentation. Dot size adapts to the board (bigger for small boards).

## Customising without code

In `overlay.meta`: `title`, `lede`, `stats` (only facts the graph cannot know), `method`,
`theme.accent` (`#rrggbb`), `layerOrder` (top-to-bottom order on the map, e.g. docs → CLI → tools →
wire → clients). Layer colours come from a 10-step palette tuned for light and dark; set `color` on a
layer in the config to override.

To restyle, copy `assets/board-template.html`, edit the CSS variables at the top, and render with
`wb render board.json --template my-template.html`. Keep the data block and the
"every count is derived" rule.

## For agents

Agents should not read the HTML. Use:

- `wb report board.json` (markdown, small): counts, join coverage, gaps, unresolved, findings.
- `wb query board.json <name>`: one name's chain with anchors.
- `jq` over `board.json` for anything else, e.g. `jq '.unresolved[] | select(.join=="cli>mcp")'`.

## Sharing

The HTML is a static file: attach it, commit it to `docs/`, serve it from any static host, or publish it
through your agent platform's artifact or page feature. It embeds file paths, line numbers and short
quotes from the repository, so share it with the same audience as the code. Regenerate rather than
hand-edit: the board is a view of `board.json`.
