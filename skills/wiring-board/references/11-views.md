# 11 · Views: where a board can be seen

One `board.json`, five renderings. Pick by where the reader already is. Every rendering derives its
numbers from the board, so they always agree with each other.

| format | command | file | where it shows up |
|---|---|---|---|
| Interactive HTML | `render --format html` | `wiring-board.html` | any browser; VS Code / Cursor Simple Browser via `serve`; Codespaces and dev-container forwarded ports; GitHub Pages; CI artifacts; the agent platform's artifact or page feature |
| GitHub Markdown + Mermaid | `render --format md` | `board.md` | GitHub PRs, issues, discussions, wikis and Markdown files; Actions job summaries; Copilot Chat; Visual Studio and VS Code Markdown preview; any Markdown tool |
| Mermaid | `render --format mermaid`, `query <name> --format mermaid` | `board.mmd` | anywhere Mermaid renders: GitHub, VS Code chat and preview, Visual Studio, GitLab, Notion, Obsidian, mermaid.live |
| SARIF 2.1.0 | `render --format sarif [--orphans]` | `board.sarif` | GitHub code scanning (alerts plus PR annotations), the VS Code SARIF Viewer, Visual Studio, Azure DevOps |
| Text report | `report` | `report.md` | terminals, logs, and agents that should not read the whole graph |

`all` writes every format into `.wiring/` in one go. Use `--out -` to print any rendering to stdout.

## Links back to the code

Markdown anchors become links to exact lines when the board knows the repository:

- automatically, when `subject.repo` is a GitHub URL and `subject.commit` is set;
- explicitly, with `--link-base https://github.com/<owner>/<repo>/blob/<sha>` (in Actions:
  `${{ github.server_url }}/${{ github.repository }}/blob/${{ github.sha }}`).

When the config's `root` is a subdirectory, add `--path-prefix <dir>/` so links and SARIF locations are
relative to the repository root, not the config.

## GitHub Copilot

- **Chat in VS Code, Visual Studio, JetBrains, Copilot CLI**: ask for a wiring board (or run the prompt
  file `/wiring-board` from `.github/prompts/wiring-board.prompt.md`). The agent pastes `board.md`, which
  renders as tables plus a Mermaid diagram where the client renders Mermaid; otherwise the diagram
  shows as a code block and the tables still read correctly. For one name: `query <board> <name> --format mermaid`.
- **The interactive map from inside the editor**: `serve .wiring`, then **Simple Browser: Show** with the
  printed URL (VS Code, Cursor), or open the forwarded port (Codespaces, dev containers, JetBrains Gateway).
  The tasks in `assets/vscode/tasks.json` wire both commands to the Run Task menu.
- **Copilot cloud agent on GitHub.com**: assign it an issue that asks for a wiring board. Have it commit
  `wiring.config.json`, `.wiring/overlay.json` and `.wiring/board.md`, so the pull request shows the
  board rendered by GitHub. The custom agent in `.github/agents/wiring-board.agent.md` carries these instructions.
- **Copilot code review**: findings uploaded as SARIF appear as annotations on the changed lines, next to
  Copilot's own review comments.

## GitHub without an agent

`assets/github/wiring-board.yml` is a ready workflow. Copy it to `.github/workflows/`. On every pull
request and push to `main` it:

1. builds the board with line links to the commit;
2. writes `board.md` into the **job summary**;
3. posts one **sticky PR comment** (found again by a hidden marker and edited in place) with the same
   Markdown, trimmed to GitHub's comment limit;
4. uploads `board.sarif` to **code scanning**: alerts on the Security tab and annotations in the PR.
   This needs a public repository or GitHub Code Security; the step is allowed to fail otherwise;
5. uploads the **HTML board** as a run artifact;
6. fails on **drift** when a committed `.wiring/graph.json` exists (the check runs before the build
   rewrites that file, and the job still publishes the board before failing);
7. optionally deploys the HTML to **GitHub Pages**: set the repository variable
   `WIRING_BOARD_PAGES=true` and choose Settings → Pages → Source: GitHub Actions.

## Other editors and tools

- **Cursor, Windsurf, Zed**: same as VS Code. Use `serve` for the map and Markdown for chat.
- **JetBrains IDEs**: open `board.md` in the Markdown preview (Mermaid is supported there); open the HTML
  in the built-in browser preview, or use `serve`.
- **Terminals and SSH sessions**: `report`, `query`, and `serve --host 0.0.0.0` behind your own port forward.
- **Docs sites and knowledge bases**: `board.md` drops into MkDocs, Docusaurus, GitLab, Notion and Obsidian;
  `board.mmd` into anything that renders Mermaid.

## Sizes and limits

- A GitHub comment allows 65,536 characters. `--max-chars` (default 60,000) drops the file tree, orphan
  list, unresolved list, join table and glue table, in that order, and says what it dropped. If the header,
  diagram, P1 evidence and findings table alone are still too long, the text is cut at a line boundary and
  any open code fence is closed, so the note and footer still render.
- A job summary allows about 1 MiB; the workflows render it with `--max-chars 900000` so it is complete.
  (`board.md` written by `all` uses the 60,000 default, sized for a PR comment.)
- Code scanning shows at most a few thousand results per upload. SARIF is capped at 5,000 results; the
  run's `properties.truncatedFrom` records how many there were.
- `serve` binds to 127.0.0.1, is read-only, has no directory listing, serves no dotfiles, resolves symlinks
  before checking that a file is inside the folder, answers malformed URLs with 400, and in single-file
  mode serves only that file.
- Data from the repository is escaped in every view: no HTML, no table-splitting pipes, no `@`-mentions in
  Markdown; no `%%` directives, backticks or quotes that could end a label in Mermaid.
