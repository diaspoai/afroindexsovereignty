# Review logs — INTERP indicator reasoning

Every **INTERP** score (analyst reading against an `interp_rubric` anchor —
currently **B2** elite-capture and **B4** foreign-sector-ownership) must be
*anchored to sourced evidence* (spec A5). The numeric receipt proves the
evidence exists; the **review log** proves the *judgment* is defensible.

## Convention

- **One file per (country, indicator):** `evidence/review-log/<ISO3>-<indicator>.md`
  (e.g. `BFA-B2.md`). Every score for that country+indicator sets
  `review_log_id: "<ISO3>-<indicator>"` and shares this one document.
- `validate.ts` **fails** if any INTERP score's `review_log_id` has no
  non-empty file here. See [ADR 0008](../../docs/decisions/0008-interp-review-logs.md).

## What a review log must contain

For each rubric-level step in the indicator's timeline:

1. the **year / period** and the **rubric level** chosen (with its score);
2. the **sourced evidence** it rests on — resolvable URLs, each also captured
   as an evidence receipt;
3. the **reasoning**: why this level and not the adjacent ones;
4. any **alternative reading** a reviewer might hold (the honest counter-case).

## Template

```markdown
# BFA · B2 — Economic-control concentration (elite capture)

Rubric (interp_rubric): 100 no documented concentration · 60 regime-connected
firms present · 20 ruling-clan capture of resource rents.

## 2000 — level 60 (regime-connected firms present)
- Evidence: <url1>, <url2>
- Reasoning: <why 60 — regime-linked firms documented, but no single-clan rent capture>
- Alternative reading: <e.g. could be 20 if X; rejected because Y>

## 2015 — level 100 (no documented concentration)
- Evidence: ...
- Reasoning: ...
```

Keep it factual and sourced — this is the audit trail for a judgment, not an opinion piece.
