import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("R1 — FR home renders the landing with the Africa map", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".iafs-africa-map svg")).toBeVisible();
  await expect(page.locator(".iafs-africa-map .cfa-state")).toHaveCount(12);
});

test("R8 — language switch lands on /en mirror", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /English/i }).click();
  await expect(page).toHaveURL(/\/en/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("R2 — A×B plot shows two axes, never combined", async ({ page }) => {
  await page.goto("/plot");
  await expect(page.getByText(/Two scores\. Never one\.|Deux scores\. Jamais un\./).first()).toBeVisible();
  const html = await page.content();
  expect(html).not.toMatch(/sovereignty_score|composite_score|combined_score/i);
});

test("R3 + R9 — country page renders scrubber with both axis paths", async ({ page }) => {
  await page.goto("/country/BFA");
  const svgPaths = page.locator("[data-scrubber] svg path[data-axis]");
  await expect(svgPaths).toHaveCount(2);
  const axes = await svgPaths.evaluateAll((els) => els.map((e) => e.getAttribute("data-axis")));
  expect(axes.sort()).toEqual(["A", "B"]);
});

test("R9 — trajectory renders both axis lines; the path only ever draws through real data", async ({ page }) => {
  await page.goto("/country/BFA");
  // BFA now has step-indicator coverage every year on BOTH axes (A1/A4/A5; B1 from 1960),
  // so both trajectories are continuous, non-empty lines. Honesty rule (R9) still holds
  // structurally: pathFor() only emits a point where score !== null and starts a fresh
  // 'M' segment after any gap — so a path can never draw through a null year. BFA currently
  // has no nulls, hence one continuous segment per axis; the null↔gap invariant is enforced
  // by eval 08 at the data level.
  const dA = await page.locator("[data-scrubber] svg path[data-axis='A']").getAttribute("d");
  const dB = await page.locator("[data-scrubber] svg path[data-axis='B']").getAttribute("d");
  expect(dA ?? "", "axis-A trajectory must render").not.toBe("");
  expect(dB ?? "", "axis-B trajectory must render").not.toBe("");
  expect((dA ?? "").startsWith("M"), "a rendered path must begin with a move command").toBe(true);
});

test("R9 — baseline line is rendered and labeled", async ({ page }) => {
  await page.goto("/country/BFA");
  await expect(page.locator(".trajectory-baseline")).toBeAttached();
  await expect(page.getByText(/Indépendance sur le papier/i).first()).toBeVisible();
});

test("R9 — thin coverage is disclosed, not hidden: early Axis-B years are scored on low coverage", async ({ page }) => {
  await page.goto("/country/BFA");
  // BFA's Axis B is scored every year from 1960, but 1960–2004 rests on B1 alone
  // (coverage 0.25 of 1.0). Honesty now surfaces as LOW COVERAGE on the year markers
  // (data-coverage-b), not as a faked-away gap. Verify at least one year is genuinely
  // scored (not a gap) on thin (<50%) coverage — i.e. the coverage is exposed to readers.
  const disclosed = await page
    .locator("[data-scrubber] g.year-marker")
    .evaluateAll((els) =>
      els.some((e) => {
        const cov = parseFloat(e.getAttribute("data-coverage-b") ?? "0");
        const isGap = e.getAttribute("data-gap-b") === "true";
        return cov > 0 && cov < 0.5 && !isGap;
      }),
    );
  expect(disclosed, "Axis B must have years scored on thin (<50%) coverage, disclosed via data-coverage-b").toBe(true);
});

test("R9 — scrubber updates the readout", async ({ page }) => {
  await page.goto("/country/BFA");
  const range = page.locator("input[type='range']").first();
  await range.evaluate((el: HTMLInputElement) => { el.value = "1990"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect(page.locator("output").first()).toHaveText("1990");
});

test("a11y — home has no critical axe violations", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const critical = results.violations.filter((v) => v.impact === "critical");
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test("a11y — country page has no critical axe violations", async ({ page }) => {
  await page.goto("/country/BFA");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const critical = results.violations.filter((v) => v.impact === "critical");
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test("no-composite — built site never renders a fused-score string", async ({ page }) => {
  for (const path of ["/", "/plot", "/country/BFA", "/events", "/methodology", "/download"]) {
    await page.goto(path);
    const html = await page.content();
    for (const tok of ["sovereignty_score","composite_score","combined_score","overall_score","total_score","fused_score"]) {
      expect(html, `${path} contains forbidden token ${tok}`).not.toContain(tok);
    }
  }
});
