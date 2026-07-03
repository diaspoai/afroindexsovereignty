/**
 * Pure receipt verification.
 *
 * Given a Receipt (what was recorded at fetch time) and the freshly
 * re-fetched source + a probe of the wayback snapshot, return [] if
 * everything verifies or string[] of errors if anything drifted.
 *
 * Pure function: takes synthesized data, returns errors. The actual
 * fetch lives in scripts/lib/fetcher.ts and is wired together in
 * evals/06_anti_fabrication.test.ts. This split makes the verifier
 * unit-testable without network mocking.
 */
import type { Receipt } from "./realmode-guard.ts";

export interface FetchedSource {
  source_url: string;
  http_status: number;            // 0 if request failed before status was read
  content_sha256: string;         // empty string if fetch failed
  fetch_error?: string;
}

export interface WaybackProbe {
  wayback_url: string;
  http_status: number;            // 0 if request failed
  probe_error?: string;
}

export interface VerifyInput {
  receipt: Receipt;
  fresh_fetch: FetchedSource;
  wayback_probe: WaybackProbe;
}

export interface DatasetExtractCheck {
  receipt: Receipt;
  extract_exists: boolean;
  extract_sha256: string;   // "" if the file was missing/unreadable
}

/**
 * Verify a verify_via="dataset_extract" receipt.
 *
 * These cover values that live only inside large DOI-frozen datasets
 * (UN Comtrade bulk, Voeten UN-voting, World Bank/IMF/SIPRI) which cannot
 * be byte-hashed as a small web page. Instead the exact source rows are
 * committed to the repo as an extract file; the receipt's content_sha256
 * is the sha256 of THAT committed file. Verification is deterministic and
 * offline — no live fetch, no Wayback dependency — so CI never flakes on
 * these, and provenance is stronger than a snapshot of a page that does
 * not even contain the number (the actual rows used are in the repo,
 * re-derivable from the cited dataset_doi + dataset_file).
 *
 * Pure: the eval reads the extract file, hashes it, and passes the result
 * here. No filesystem access in this function.
 */
export function verifyDatasetExtractReceipt(input: DatasetExtractCheck): string[] {
  const { receipt, extract_exists, extract_sha256 } = input;
  const errors: string[] = [];
  const ref = receipt.score_ref;

  if (!receipt.extract_path) {
    errors.push(`receipt ${ref}: verify_via=dataset_extract but no extract_path recorded`);
    return errors;
  }
  if (!receipt.dataset_doi) {
    errors.push(`receipt ${ref}: verify_via=dataset_extract but no dataset_doi recorded`);
  }
  if (!extract_exists) {
    errors.push(`receipt ${ref}: extract file missing at ${receipt.extract_path} (dataset_extract receipt cannot be verified)`);
    return errors;
  }
  if (extract_sha256 && extract_sha256 !== receipt.content_sha256) {
    errors.push(
      `receipt ${ref}: extract content_sha256 drift — committed extract at ${receipt.extract_path} changed since the receipt was written. ` +
      `Receipt: ${receipt.content_sha256.slice(0, 12)}… Extract: ${extract_sha256.slice(0, 12)}…`,
    );
  }
  return errors;
}

export function verifyReceiptAgainstFresh(input: VerifyInput): string[] {
  const { receipt, fresh_fetch, wayback_probe } = input;
  const errors: string[] = [];
  const ref = receipt.score_ref;

  // ── Source side ─────────────────────────────────────────────────
  if (fresh_fetch.fetch_error) {
    errors.push(`receipt ${ref}: source re-fetch failed — ${fresh_fetch.fetch_error}`);
  } else {
    if (fresh_fetch.http_status < 200 || fresh_fetch.http_status >= 300) {
      errors.push(`receipt ${ref}: source returned HTTP ${fresh_fetch.http_status} (was ${receipt.http_status} at receipt time)`);
    }
    if (fresh_fetch.content_sha256 && fresh_fetch.content_sha256 !== receipt.content_sha256) {
      errors.push(
        `receipt ${ref}: content_sha256 drift — source changed since receipt was written. ` +
        `Receipt: ${receipt.content_sha256.slice(0, 12)}… Fresh: ${fresh_fetch.content_sha256.slice(0, 12)}…`
      );
    }
  }

  // ── Wayback side ────────────────────────────────────────────────
  if (wayback_probe.probe_error) {
    errors.push(`receipt ${ref}: wayback probe failed — ${wayback_probe.probe_error}`);
  } else if (wayback_probe.http_status < 200 || wayback_probe.http_status >= 400) {
    errors.push(`receipt ${ref}: wayback_url returned HTTP ${wayback_probe.http_status} (snapshot unreachable)`);
  }

  return errors;
}
