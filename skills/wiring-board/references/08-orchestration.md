# 08 · Running it with one agent or many

The procedure is the same at any scale. What changes is who reads what. Nothing here depends on a
particular vendor, model or agent runtime; "agent" means any worker that can read files and run a shell
(a sub-agent, a second chat session, a CI job, or a person).

## Single agent (default)

1. Steps 1–5 of `SKILL.md` in one context: config, extract, report.
2. Work one dimension at a time. Keep only `report.md`, `wb query` output and the lines you read in context.
3. Write candidates to `.wiring/overlay.json` as `UNVERIFIED`.
4. **Verify in a fresh context**: start a new session (or clear context) that has only the overlay and
   the repo, re-run each repro, and set verdicts. Record in `meta.method.confirmation` that verification
   was a separate pass by the same model, not an independent agent.
5. Lead pass: re-read every P1 by hand, write evidence, glue, build.

## Several agents (lanes)

```
            lead: config + extract + report, splits dimensions
        ┌──────────────┬──────────────┬──────────────┐
     worker A       worker B       worker C        …       (one dimension each, budgeted)
        └──────┬───────┴──────┬───────┴──────┬───────┘
          verifier X      verifier Y      (never verifies its own lane)
               └──────────────┴─── lead: P1 re-check, evidence, glue, build, render
```

- Workers get: the dimension, the layers involved, the `report.md` sections for those layers, the
  reading budget, and the finding format. They do not get other lanes' output.
- Verifiers get: a list of candidate findings from another lane and the repo. Nothing else.
- The lead merges, de-duplicates (same anchors → one finding), and owns ids.
- Use your strongest available model for the lead and verifiers' judgement calls and a fast one for
  extraction-heavy workers, if your platform lets you choose; the protocol does not require it.

## Prompts (copy, fill the brackets)

### Worker

```
You are reviewing one dimension of a wiring board for [repo] at [commit].
Dimension: [name]. Layers: [ids and labels]. Budget: read at most [400] lines of source.
Inputs: the report sections below, and `wb query <board> <name>` for any name.
Find places where these layers disagree in a way a user or maintainer would hit.
For each candidate, return JSON matching this shape exactly:
{ "id": "[PREFIX]-NN", "dimension": "[id]", "kind": "...", "severity": "P1|P2|P3",
  "verdict": "UNVERIFIED", "title": "...", "anchors": ["path:line", ...], "repro": "a shell command" }
Rules: anchors are lines you read, never guesses. P1 needs two anchors (one per side) and a user path.
Stop at the budget and say how far you got. [report excerpt]
```

### Verifier

```
You are verifying findings you did not write, for [repo] at [commit].
For each finding: run the repro exactly; open every anchor; decide:
CONFIRMED (reproduces as stated), UNCERTAIN (cannot check within budget),
INTENTIONAL (the repo documents this asymmetry: cite where), REFUTED (does not reproduce: say why),
and adjust severity if the user impact is overstated. Return the same JSON with verdict, severity and a
one-line note. Do not add new findings. [findings]
```

### Lead

```
Merge verified findings. Drop REFUTED (keep them in a separate log). For each P1, open both anchors and
write evidence: left {label, items[{anchor, quote, highlight}]}, right {...}, verdict sentence.
Quote verbatim. Then write one glue row per layer pair with level none|names|hand|construction.
Run `wb all --config wiring.config.json` and fix every law error.
```

## Budgets

State them up front and report overruns. A worker that exceeded its budget or was cut off is noted in
`meta.method.confirmation`; its findings are not wrong, but the dimension is not exhausted.

## Cost shape

Extraction and joins are free (scripts). Context is spent on reading anchored lines, not whole files:
on a 140k-line repository a full seven-layer board needed roughly 3% of the lines to be read by any model.
