# ADR 0007 — Receipts may verify via a committed dataset extract

**Status:** Accepted · 2026-07-03

## Context

ADR 0006 gave receipts `verify_via: "live" | "wayback"`. Both re-verify a
receipt by **fetching a small web page and hashing its bytes** — the live
`source_url` or an immutable Wayback snapshot of it. That covers sources
whose value is *visible in a small page*: treaty texts, gov PDFs,
communiqués, news articles.

It breaks down for **dataset-derived indicators**, where the value lives
only inside a large statistical dataset behind a DOI. We hit this landing
BFA's first annual-series data:

- **A6 (UN-voting coincidence with France)** — the value is one cell in the
  Bailey–Strezhnev–Voeten UNGA voting dataset (Harvard Dataverse, DOI
  `10.7910/DVN/LEJUQZ`). The agreement-scores file is **~63 MB**; it
  redirects through an expiring presigned S3 URL; the DOI landing page is a
  2 KB JavaScript shell that **drifts after capture then settles** (a
  3-probe stability check passed at capture, Wayback served a different
  hash minutes later) and 503s under load. No small, byte-stable web page
  contains "BFA–France 1995 = 65.13%".
- The same shape blocks **A2 bulk Comtrade**, **A3** (World Bank/OECD/AFD),
  and most of **Axis B** (B2/B3/B4/B5 from World Bank/IMF/FAO). This is not
  a one-off; it is the majority of the annual layer.

The `verify_via: "wayback"` shortcut (cite the DOI landing page, document
the extraction in the note) was tried and **failed eval 06**: the JS-shell
snapshot is not byte-stable over time, so CI drifts. Byte-hashing the 63 MB
file is a non-starter — the 15 s fetch timeout can't pull it, and CI would
re-fetch it once per receipt per run.

Alternatives considered:

- **A**: raise the fetch timeout + hash the whole dataset file. Rejected —
  63 MB × N receipts × every CI run is absurd, and the presigned-S3 /
  crawler-blocking issues make Wayback archival unreliable anyway.
- **B**: cite the DOI landing page via `verify_via: "wayback"`. Rejected —
  empirically flaky (JS shell drifts + 503s); provenance is also weak
  (the archived page does not contain the number).
- **C**: commit the exact source rows used as a small file in the repo,
  hash **that**, and cite the DOI + file + filter for independent
  re-derivation. Deterministic, offline, CI-stable; provenance is
  *stronger* than a snapshot of a page that lacks the number.

## Decision

Adopt **option C**: a third mode `verify_via: "dataset_extract"`.

A `dataset_extract` receipt carries three extra fields and **no**
`wayback_url`:

- `extract_path` — repo-relative path to a committed file holding the exact
  source rows used (e.g. `evidence/<sha>/BFA-A6-1995.extract.tsv`).
- `dataset_doi` — the dataset's DOI / persistent id (e.g. `10.7910/DVN/LEJUQZ`).
- `dataset_file` — the file within the dataset + the filter applied
  (e.g. `AgreementScoresAll_Jun2024.csv (fileId 10295876); ccode1=220,ccode2=439,year=1995`).

`content_sha256` is the sha256 of the **committed extract file**, not of a
web fetch. eval 06 verifies such receipts **offline**: read `extract_path`,
hash it, compare to `content_sha256`. No network, so CI never flakes on
them. `source_url` stays the human-facing DOI landing page (resolvable, for
readers) but is not byte-hashed.

`tools/research/capture.ts` gains `--verify-via dataset-extract` with
`--extract-file <path> --dataset-doi <doi> --dataset-file <desc>`: it
best-effort confirms `source_url` resolves (records a real `http_status`,
warns but does not fail on non-2xx), copies the extract next to the
receipt, and hashes it.

## Consequences

**Better:**
- Dataset-derived indicators (A6 now; A2 bulk, A3, Axis B next) become
  verifiable without depending on Wayback archiving huge/dynamic resources.
- **Stronger** provenance than a page snapshot: the actual rows used are in
  the repo, hash-locked, and independently re-derivable from the cited
  `dataset_doi` + `dataset_file`.
- eval 06 verification of these receipts is deterministic and offline — no
  network flake, no 63 MB fetch, fast in CI.

**Costs accepted:**
- The extract is a **transcription** the maintainer commits; anti-fabrication
  now leans on reviewer diligence (does the extract match the cited dataset?)
  rather than a live re-fetch. Mitigated by: the DOI + file + filter are
  recorded for anyone to re-derive, and the extract is small and reviewable
  in the PR diff. This is the standard academic data-citation posture.
- Repo carries small extract files under `evidence/`. Kept tiny (the rows
  used, not the dataset).

**Off-limits without superseding this ADR:**
- Using `dataset_extract` for values that *do* have a small stable web page
  (use `live`/`wayback` — a live re-fetch is stronger there).
- Committing an extract that is not a faithful copy of the cited dataset
  rows. The extract must be exactly what the dataset returns for the filter.

**When to use each:**
- `verify_via: "live"` — gov PDFs, official statements at stable URLs.
- `verify_via: "wayback"` — Wikipedia, news, blogs (mutable small pages).
- `verify_via: "dataset_extract"` — values that exist only inside large
  DOI-frozen datasets (Comtrade bulk, Voeten UN-voting, World Bank / IMF /
  OECD / SIPRI / FAO series) with no small byte-stable page.

## Links

- Schema: `schemas/receipt.schema.json` (`verify_via` enum + conditional required)
- Verifier: `scripts/lib/anti-fabrication-verify.ts` (`verifyDatasetExtractReceipt`)
- Eval: `evals/06_anti_fabrication.test.ts` (`dataset_extract` branch)
- Tool: `tools/research/capture.ts` (`--verify-via dataset-extract`)
- Type: `scripts/lib/realmode-guard.ts` (Receipt interface)
- Supersedes nothing; extends ADR 0006.
