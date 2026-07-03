import { describe, it, expect } from "vitest";
import { verifyReceiptAgainstFresh, verifyDatasetExtractReceipt, type FetchedSource, type WaybackProbe } from "./anti-fabrication-verify.ts";
import type { Receipt } from "./realmode-guard.ts";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

function receipt(over: Partial<Receipt> = {}): Receipt {
  return {
    score_ref: "BFA/A2/2024",
    source_url: "https://comtrade.un.org/x",
    fetched_at: "2026-06-28T00:00:00Z",
    http_status: 200,
    content_sha256: HASH_A,
    wayback_url: "https://web.archive.org/web/2026/https://comtrade.un.org/x",
    ...over,
  };
}
function fresh(over: Partial<FetchedSource> = {}): FetchedSource {
  return {
    source_url: "https://comtrade.un.org/x",
    http_status: 200,
    content_sha256: HASH_A,
    ...over,
  };
}
function wayback(over: Partial<WaybackProbe> = {}): WaybackProbe {
  return {
    wayback_url: "https://web.archive.org/web/2026/https://comtrade.un.org/x",
    http_status: 200,
    ...over,
  };
}

describe("verifyReceiptAgainstFresh", () => {
  it("returns [] when everything matches", () => {
    expect(verifyReceiptAgainstFresh({
      receipt: receipt(), fresh_fetch: fresh(), wayback_probe: wayback(),
    })).toEqual([]);
  });

  it("flags content_sha256 drift (source changed since receipt)", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt({ content_sha256: HASH_A }),
      fresh_fetch: fresh({ content_sha256: HASH_B }),
      wayback_probe: wayback(),
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("content_sha256 drift");
    expect(errs[0]).toContain("BFA/A2/2024");
  });

  it("flags failed source fetch", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt(),
      fresh_fetch: fresh({ http_status: 0, content_sha256: "", fetch_error: "ENOTFOUND" }),
      wayback_probe: wayback(),
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("source re-fetch failed");
    expect(errs[0]).toContain("ENOTFOUND");
  });

  it("flags non-2xx source status", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt(),
      fresh_fetch: fresh({ http_status: 404, content_sha256: HASH_A }),
      wayback_probe: wayback(),
    });
    // 404 → status error fires; sha may still match the cached 404 page
    expect(errs.some((e) => e.includes("HTTP 404"))).toBe(true);
  });

  it("flags wayback probe failure", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt(),
      fresh_fetch: fresh(),
      wayback_probe: wayback({ http_status: 0, probe_error: "timeout" }),
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("wayback probe failed");
  });

  it("flags wayback non-2xx", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt(),
      fresh_fetch: fresh(),
      wayback_probe: wayback({ http_status: 404 }),
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("wayback_url returned HTTP 404");
  });

  it("aggregates multiple errors in one pass", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt({ content_sha256: HASH_A }),
      fresh_fetch: fresh({ http_status: 500, content_sha256: HASH_B }),
      wayback_probe: wayback({ http_status: 404 }),
    });
    // 3 errors: source HTTP 500, sha drift, wayback 404
    expect(errs.length).toBe(3);
  });

  it("accepts wayback 3xx as success (HEAD-then-redirect path)", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt(),
      fresh_fetch: fresh(),
      wayback_probe: wayback({ http_status: 301 }),
    });
    expect(errs).toEqual([]);
  });

  it("works for event receipts (score_ref event/<id>)", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt({ score_ref: "event/bfa-severance-2026" }),
      fresh_fetch: fresh({ content_sha256: HASH_B }),
      wayback_probe: wayback(),
    });
    expect(errs[0]).toContain("event/bfa-severance-2026");
  });

  // verify_via is consumed by eval 06 (caller), not the verifier itself —
  // the verifier just compares the fresh_fetch hash to receipt.content_sha256
  // regardless of which URL was fetched. These cases prove the verifier is
  // verify_via-agnostic: same hash → ok, different hash → error, no matter
  // which URL the caller chose to re-fetch.
  it("verify_via='wayback': verifier accepts the snapshot-hash flow when caller fetched wayback", () => {
    // Caller fetched receipt.wayback_url and got HASH_A; receipt also stores HASH_A.
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt({ verify_via: "wayback" }),
      fresh_fetch: fresh({ source_url: "https://web.archive.org/web/.../foo", content_sha256: HASH_A }),
      wayback_probe: wayback({ http_status: 200 }),
    });
    expect(errs).toEqual([]);
  });

  it("verify_via='wayback': drift on the snapshot still fires", () => {
    const errs = verifyReceiptAgainstFresh({
      receipt: receipt({ verify_via: "wayback", content_sha256: HASH_A }),
      fresh_fetch: fresh({ source_url: "https://web.archive.org/web/.../foo", content_sha256: HASH_B }),
      wayback_probe: wayback({ http_status: 200 }),
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("content_sha256 drift");
  });
});

function dsReceipt(over: Partial<Receipt> = {}): Receipt {
  return {
    score_ref: "BFA/A6/1995",
    source_url: "https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/LEJUQZ",
    fetched_at: "2026-07-02T00:00:00Z",
    http_status: 200,
    content_sha256: HASH_A,
    verify_via: "dataset_extract",
    extract_path: "evidence/abc1234/BFA-A6-1995.extract.tsv",
    dataset_doi: "10.7910/DVN/LEJUQZ",
    dataset_file: "AgreementScoresAll_Jun2024.csv (fileId 10295876); ccode1=220,ccode2=439,year=1995",
    ...over,
  };
}

describe("verifyDatasetExtractReceipt", () => {
  it("returns [] when the committed extract hash matches", () => {
    expect(verifyDatasetExtractReceipt({
      receipt: dsReceipt(), extract_exists: true, extract_sha256: HASH_A,
    })).toEqual([]);
  });

  it("flags extract hash drift (committed extract changed)", () => {
    const errs = verifyDatasetExtractReceipt({
      receipt: dsReceipt({ content_sha256: HASH_A }), extract_exists: true, extract_sha256: HASH_B,
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("extract content_sha256 drift");
    expect(errs[0]).toContain("BFA/A6/1995");
  });

  it("flags a missing extract file", () => {
    const errs = verifyDatasetExtractReceipt({
      receipt: dsReceipt(), extract_exists: false, extract_sha256: "",
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("extract file missing");
  });

  it("flags a receipt with no extract_path", () => {
    const errs = verifyDatasetExtractReceipt({
      receipt: dsReceipt({ extract_path: undefined }), extract_exists: false, extract_sha256: "",
    });
    expect(errs.length).toBe(1);
    expect(errs[0]).toContain("no extract_path");
  });

  it("flags a receipt with no dataset_doi", () => {
    const errs = verifyDatasetExtractReceipt({
      receipt: dsReceipt({ dataset_doi: undefined }), extract_exists: true, extract_sha256: HASH_A,
    });
    expect(errs.some((e) => e.includes("no dataset_doi"))).toBe(true);
  });

  it("does no network I/O — verification is purely local (offline, deterministic)", () => {
    // Same inputs → same result, no fetch involved. This is the whole point:
    // dataset_extract receipts never flake in CI.
    const a = verifyDatasetExtractReceipt({ receipt: dsReceipt(), extract_exists: true, extract_sha256: HASH_A });
    const b = verifyDatasetExtractReceipt({ receipt: dsReceipt(), extract_exists: true, extract_sha256: HASH_A });
    expect(a).toEqual(b);
    expect(a).toEqual([]);
  });
});
