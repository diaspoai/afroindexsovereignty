import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadCountries, loadMethodology, loadScoresFor, REPO_ROOT } from "../scripts/lib/io.ts";
import { createHash } from "node:crypto";
import { loadReceipts } from "../scripts/lib/receipts.ts";
import { verifyReceiptAgainstFresh, verifyDatasetExtractReceipt } from "../scripts/lib/anti-fabrication-verify.ts";
import { freshFetch, waybackProbe } from "../scripts/lib/fetcher.ts";

// ── Network resilience for eval 06 ──────────────────────────────────────
// The Wayback Machine rate-limits and occasionally times out / serves not-yet-
// propagated fresh snapshots. Firing every receipt's fetch in one big Promise.all
// burst makes this worse as the receipt count grows (a whole PR fails because a
// few large or fresh snapshots got throttled). Two guards:
//   1. bounded concurrency (mapPool) — never hammer Wayback with N parallel gets;
//   2. retry-with-backoff — a transient throw / 429 / 5xx / not-yet-propagated 404
//      is retried a few times before it counts as a real failure.
// A genuine content_sha256 drift is NOT retried away — the verifier still compares
// the (successfully fetched) body against the receipt, so fabrication/staleness is
// caught exactly as before. Retry only rescues transient *fetch* failures.
const FETCH_CONCURRENCY = 6;
const FETCH_ATTEMPTS = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function transientOk(status: number, err?: string): boolean {
  return !err && status >= 200 && status < 400;
}

async function freshFetchRetry(url: string, attempts = FETCH_ATTEMPTS) {
  let r = await freshFetch(url);
  for (let i = 1; i < attempts && !transientOk(r.http_status, r.fetch_error); i++) {
    await sleep(1500 * i);
    r = await freshFetch(url);
  }
  return r;
}

async function waybackProbeRetry(url: string, attempts = FETCH_ATTEMPTS) {
  let r = await waybackProbe(url);
  for (let i = 1; i < attempts && !transientOk(r.http_status, r.probe_error); i++) {
    await sleep(1500 * i);
    r = await waybackProbe(url);
  }
  return r;
}

/** Map with bounded concurrency, preserving input order. */
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Anti-fabrication / trajectory eval.
 *
 * The project's credibility line.
 *
 * Dummy mode (methodology.mode === "dummy"):
 *   - example.invalid URLs are whitelisted; no network calls.
 *   - We only verify the harness is wired and receipt files (if present)
 *     parse against the schema.
 *
 * Real mode (methodology.mode === "real"):
 *   - Every receipt under evidence/**\/*.json is verified by re-fetching
 *     its source_url and probing its wayback_url.
 *   - Fresh sha256 must match the receipt's content_sha256 (catches both
 *     source-drift AND fabricated receipts — a faked receipt would point
 *     to a URL whose actual content hashes differently).
 *   - Wayback snapshot must resolve (2xx/3xx).
 *
 * Escape hatch for offline local dev:
 *   IAFS_SKIP_NETWORK_EVALS=1 skips the network-bound checks in real mode
 *   with a logged warning. CI never sets this; CI always runs the network
 *   verification when in real mode.
 */
describe("eval 06: anti-fabrication", () => {
  const methodology = loadMethodology();

  it("evidence/ directory exists (harness wired)", () => {
    expect(existsSync(join(REPO_ROOT, "evidence")), "evidence/ directory must exist — anti-fabrication harness").toBe(true);
  });

  it("receipt schema is well-formed for any receipts present", () => {
    const root = join(REPO_ROOT, "evidence");
    if (!existsSync(root)) return;
    const shas = readdirSync(root).filter((f) => !f.startsWith("."));
    for (const sha of shas) {
      const dir = join(root, sha);
      const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
      for (const f of files) {
        const r = JSON.parse(readFileSync(join(dir, f), "utf-8"));
        for (const k of ["score_ref","source_url","fetched_at","http_status","content_sha256"]) {
          expect(r[k], `${sha}/${f} missing ${k}`).toBeDefined();
        }
        if (r.verify_via === "dataset_extract") {
          for (const k of ["extract_path","dataset_doi","dataset_file"]) {
            expect(r[k], `${sha}/${f} (dataset_extract) missing ${k}`).toBeDefined();
          }
        } else {
          expect(r.wayback_url, `${sha}/${f} missing wayback_url`).toBeDefined();
        }
      }
    }
  });

  it("dummy-mode: every score's source_url is on example.invalid (no fabrication possible)", () => {
    if (methodology.mode !== "dummy") return;
    for (const country of loadCountries()) {
      for (const s of loadScoresFor(country.iso3)) {
        const host = new URL(s.source_url).host;
        expect(host.endsWith("example.invalid"), `${country.iso3} ${s.indicator_id}: dummy mode requires example.invalid, got ${host}`).toBe(true);
      }
    }
  });

  it("real-mode: re-fetches every receipt's source + probes wayback snapshot", async () => {
    if (methodology.mode !== "real") return;

    const skip = process.env.IAFS_SKIP_NETWORK_EVALS === "1";
    if (skip) {
      // Offline local-dev escape hatch. CI never sets this.
      // eslint-disable-next-line no-console
      console.warn("eval 06: IAFS_SKIP_NETWORK_EVALS=1 — skipping network verification (CI does not honor this).");
      return;
    }

    const receipts = loadReceipts().map((r) => r.receipt);
    expect(receipts.length, "real mode requires at least one receipt").toBeGreaterThan(0);

    const allErrors: string[] = [];
    // Run each receipt's fresh-fetch + wayback-probe in parallel,
    // collect verification errors.
    //
    // verify_via:
    //   "live" (default) — fresh-fetch source_url and hash it; probe wayback
    //     URL separately (HEAD) to confirm the snapshot still resolves
    //   "wayback" — fresh-fetch the wayback URL itself (immutable snapshot);
    //     no separate probe needed (the fetch IS the probe)
    const verifications = await mapPool(receipts, FETCH_CONCURRENCY, async (receipt) => {
        const via = receipt.verify_via ?? "live";
        if (via === "dataset_extract") {
          // Offline, deterministic: hash the committed extract file and
          // compare to the receipt. No network — never flakes in CI.
          const rel = receipt.extract_path ?? "";
          const abs = join(REPO_ROOT, rel);
          let extract_exists = false;
          let extract_sha256 = "";
          if (rel && existsSync(abs)) {
            extract_exists = true;
            extract_sha256 = createHash("sha256").update(readFileSync(abs)).digest("hex");
          }
          return verifyDatasetExtractReceipt({ receipt, extract_exists, extract_sha256 });
        }
        const wb = receipt.wayback_url ?? "";
        if (via === "wayback") {
          const fresh_fetch = await freshFetchRetry(wb);
          // Synthesize a successful wayback_probe — the fetch already proves it resolves
          const wayback_probe = {
            wayback_url: wb,
            http_status: fresh_fetch.http_status,
            ...(fresh_fetch.fetch_error ? { probe_error: fresh_fetch.fetch_error } : {}),
          };
          return verifyReceiptAgainstFresh({ receipt, fresh_fetch, wayback_probe });
        }
        const [fresh_fetch, wayback_probe] = await Promise.all([
          freshFetchRetry(receipt.source_url),
          waybackProbeRetry(wb),
        ]);
        return verifyReceiptAgainstFresh({ receipt, fresh_fetch, wayback_probe });
      });
    for (const errs of verifications) allErrors.push(...errs);

    expect(allErrors, `anti-fabrication: ${allErrors.length} drift/missing-snapshot error(s):\n  · ${allErrors.join("\n  · ")}`).toEqual([]);
  }, 5 * 60 * 1000); // up to 5 min for fetching many sources in CI
});
