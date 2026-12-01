# 05 · The findings protocol

The graph shows *where* layers disagree. Findings say *what that means* for a user, and they must survive
a second reader. The protocol has three roles; with one agent, run them in separate contexts and say so.

## Roles

1. **Worker** (one per dimension). Reads only what the report points at, within a stated budget
   (e.g. ≤400 lines). Emits candidate findings, each with a repro command and anchors.
2. **Verifier** (never the worker that found it). Re-runs every repro exactly as written, re-reads the
   anchors, and sets a verdict. May downgrade severity or mark INTENTIONAL when the repository documents
   the asymmetry (a comment, an ADR, a docs note).
3. **Lead**. Re-checks every P1 by hand, writes the two-sided evidence (what is sent, what is read), drops
   REFUTED findings into a log outside the board, merges duplicates, and writes the glue matrix.

## Where candidates come from

- Every `unresolved` entry (a call, cell or import naming something absent).
- Names with no partner on a layer that should be complete (docs rows, client sends, router cases).
- Pairs whose names match but whose shapes may not: parameter keys, defaults, units, zero values,
  timeouts, error codes. Name joins cannot see these; read both sides.
- Duplicated tables: two hand-kept lists of the same names (they will diverge).
- Numbers that should agree: a test that pins "87 tools", a docs default of 5 s vs code's 30 s.

## Dimensions

One dimension per worker lane, chosen from the layer pairs. A useful default set for a product with a
CLI, agent tools, a wire protocol and clients:

- CLI → tools → wire join chain
- clients vs wire router (names and parameter keys)
- docs vs code (arity, flags, placeholders, defaults)
- process, daemon and environment wiring
- tests as the glue map (what is exercised, what is pinned by hand)
- defaults and zero values

## A finding

| field | rule |
|---|---|
| `id` | `PREFIX-NN`, prefix per dimension (`CW-01`, `DC-14`). Stable across runs. |
| `title` | One sentence a user would recognise: the symptom first, then the cause. |
| `kind` | break · inconsistency · risk · unglued · dead · opportunity |
| `severity` | P1 wrong behaviour a user hits today · P2 wrong for some users or wrongly documented · P3 hygiene, latent, intentional |
| `verdict` | CONFIRMED · UNCERTAIN (could not afford the check) · UNVERIFIED (nobody re-ran it) · INTENTIONAL · REFUTED (drop) |
| `anchors` | Read, not guessed. ≥2 for P1 (one per side). Ranges allowed: `file.go:120-134`. |
| `repro` | A command anyone can paste: `grep -rn`, `rg`, a test invocation. Not "see code". |
| `nodes` | Optional ids to light on the map when the anchors do not equal a node's anchor. |
| `evidence` | For P1: left/right sides with verbatim quotes and `highlight` terms. |
| `note` | Optional: the user impact or why it is intentional. |

An `opportunity` finding names the typed check that would catch a whole class (e.g. "a per-method
parameter schema checked against all three clients would have caught CW-01, 02, 03, 05").

## Severity calibration

- P1 needs a concrete user path: "a caller that passes `near` gets a different element". If you cannot
  write the path, it is not P1.
- Documented-wrong is P2 when following the docs fails; P3 when the docs are only incomplete.
- Silent failures outrank loud ones at the same reach.
- Intentional asymmetries stay on the board as P3 INTENTIONAL so nobody "fixes" them twice.

## Budgets and honesty

Record in `meta.method.confirmation` how findings were confirmed, how many were refuted and dropped, and
any budget overrun ("three workers exceeded their 400-line cap; one worker's output was cut off after its
13th finding"). The board's value is that a reader knows how far to trust it.

## Evidence cards (spotlights)

For each P1, quote the line that sends and the line that reads, verbatim, with anchors, and highlight the
disagreeing token on each side. End with one sentence: who is affected, how it fails, why nothing caught
it. Re-read both lines immediately before writing the quote.

## After the board

Turn the top findings into issues or PRs with the repro and anchors pasted in. Re-run `wb extract` after
fixes; `wb diff` should show the unresolved entry gone and the join restored.
