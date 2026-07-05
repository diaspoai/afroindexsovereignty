# ADR 0008 — INTERP scores require a committed, resolvable review log

**Status:** Accepted · 2026-07-05

## Context

The index tags every indicator **HARD** (documented institutional fact or
computable public data) or **INTERP** (analyst reading, anchored to sourced
evidence) — spec A5. HARD indicators are guarded end-to-end: schema + anchor
(eval 02/04) + a re-verifiable evidence receipt (eval 06). The receipt proves
the *evidence* exists and hasn't drifted.

INTERP indicators (`interp_rubric` anchors — **B2** economic-control
concentration, **B4** strategic-sector foreign ownership) add a step a receipt
can't capture: **the judgment**. Two analysts looking at the same sourced
evidence can land on adjacent rubric levels (e.g. B2 "regime-connected firms
present" = 60 vs "ruling-clan rent capture" = 20). Without a recorded rationale,
an INTERP score is an unfalsifiable assertion — exactly what the project's
provenance discipline exists to prevent.

`schemas/score.schema.json` already carries an optional `review_log_id`, and
`add-score` already *requires* one for INTERP indicators. But nothing checked
that the id resolved to anything — a score could ship with a dangling
`review_log_id` and no reasoning anywhere.

## Decision

INTERP scores must carry a `review_log_id` that resolves to a **non-empty
markdown review log** at `evidence/review-log/<review_log_id>.md`, enforced by
`validate.ts` (fails the build otherwise — before eval 06, alongside the
real-mode receipt guard).

- **Granularity: one review log per (country, indicator)** —
  `evidence/review-log/<ISO3>-<indicator>.md` (e.g. `BFA-B2.md`). All of a
  country+indicator's INTERP datapoints share it; the file documents the whole
  rubric-level timeline as one coherent analyst narrative. (Rejected:
  one-file-per-datapoint — file sprawl and near-duplicate reasoning across
  adjacent years, for half-weight indicators.)
- The review log documents, per rubric-level step: the level chosen, the
  sourced evidence (resolvable URLs, each also captured as a receipt), the
  reasoning, and the honest alternative reading.
- INTERP datapoints still carry a `source_url` + evidence receipt like HARD
  ones — the review log is the *reasoning* layer on top, not a replacement.

## Consequences

**Better:**
- INTERP judgments become auditable and un-fudgeable: the reasoning is
  committed, reviewable in the PR diff, and required by the gate.
- The HARD/INTERP distinction stays honest — judgment is visibly separated
  from measurement, and both are anchored to sourced evidence.

**Costs accepted:**
- One extra committed artifact per country+INTERP-indicator. Small; and it is
  the audit trail the "anchored to sourced evidence" rule already implied.
- `validate.ts` gains a filesystem check (existence + non-empty). Cheap,
  deterministic, offline.

**Off-limits without superseding this ADR:**
- Shipping an INTERP score whose `review_log_id` does not resolve.
- Using an empty/placeholder review log to satisfy the check.

## Links

- Gate: `scripts/validate.ts` (INTERP review-log check)
- Convention + template: `evidence/review-log/README.md`
- Schema: `schemas/score.schema.json` (`review_log_id`)
- Tool: `tools/research/add-score.ts` (`--review-log-id`, required for INTERP)
- Builds on: ADR 0006/0007 (receipt verification for HARD/dataset evidence)
