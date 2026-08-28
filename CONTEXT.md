# IAFS — Domain & Design Language (CONTEXT)

Canonical terms for the site's visual language. Code and copy must use these
consistently. Governing spec: `docs/IAFS_Requirements_v0.3.md`. Visual ADRs:
`docs/decisions/`.

## Terms

### Provenance badge
The mono, letter-spaced label rendered in the kicker slot of any surface that
shows per-country data (country page header, landing mini-trajectory card,
plot caption). States the data's truth status, always truthfully:

- FR `DONNÉES RÉELLES · SOURCÉES` / EN `REAL DATA · SOURCED` — country has
  real scores (mode `real`, scores present).

The dummy-era label `DONNÉES FACTICES` / `DUMMY DATA` is **retired**: it may
never appear on a surface rendering real data. (Decided 2026-08, grilling
session; supersedes dummy-scaffold copy from the Phase-2 scaffold.)

Landing coverage line: the mini-trajectory section subtitle states actual
coverage honestly (e.g. "1 des 12 États scoré — Burkina Faso"), never the
retired "deux pays factices" copy.

### Kicker
Small uppercase mono label above a page h1. Public-facing: must carry meaning
for visitors, not internal spec IDs. R-numbers (R2/R5/R6…) are retired from
kickers (decided 2026-08): plot → "DEUX AXES · JAMAIS FUSIONNÉS", events →
"CHRONOLOGIE SOURCÉE", methodology → "RÈGLES PUBLIQUES · v0.3.0" (+ EN
equivalents). Spec traceability lives in code comments only.

### Coverage line
Wherever country cards render, actual coverage is stated ("N des 12 États
scorés"). The /countries page lists all 12 states: scored → rich card,
unscored → dimmed "À VENIR" card showing institutional facts only (name,
zone, currency, independence year — sourced from the map dataset), never a
score. Gaps render as gaps (NN#9) at roster level too.

### Header
Slim sticky (~64px), single-row nav (horizontal scroll on mobile), subtitle
hidden on mobile, current page marked via aria-current + accent underline.

### Raw value (BRUT)
Public tables show the raw datapoint verbatim (mirrors the downloadable
dataset); human-readable explanation attaches as secondary text/tooltip,
never replaces the raw value.

### Fonts
Self-hosted woff2 (privacy posture: no third-party calls). Google Fonts CDN
retired (decided 2026-08).

### Zone colors vs score colors
Landing map fills = monetary-zone membership only (ADR 0005). Axis colors on
country surfaces = per-country score context. Never blended (NN#1).
