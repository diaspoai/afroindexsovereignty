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

test("R9 — gap rendering: sparse axis data renders as broken segments, never a faked continuous line", async ({ page }) => {
  await page.goto("/country/BFA");
  // BFA Axis B now has sparse data (B3/B5 at a handful of years from 2005 on; most
  // years remain empty). Honesty rule (R9): the path must BREAK at gaps — i.e. multiple
  // 'M' (move) commands — never a single continuous line implying data in the empty years.
  const dB = await page.locator("[data-scrubber] svg path[data-axis='B']").getAttribute("d");
  expect(dB ?? "", "axis-B now has data → 'd' must be non-empty").not.toBe("");
  const moveCount = (dB ?? "").match(/M/g)?.length ?? 0;
  expect(moveCount, "axis-B is sparse → path must be segmented (multiple M commands), not one faked continuous sweep").toBeGreaterThan(1);
});

test("R9 — baseline line is rendered and labeled", async ({ page }) => {
  await page.goto("/country/BFA");
  await expect(page.locator(".trajectory-baseline")).toBeAttached();
  await expect(page.getByText(/Indépendance sur le papier/i).first()).toBeVisible();
});

test("R9 — gap year markers carry data-gap attribute", async ({ page }) => {
  await page.goto("/country/BFA");
  // BFA's axis B is sparse (data only at a handful of years from 2005 on) → the many
  // years without B data still carry data-gap-b="true".
  const gaps = page.locator("[data-scrubber] g.year-marker[data-gap-b='true']");
  expect(await gaps.count(), "BFA axis-B is sparse → the empty years are gaps").toBeGreaterThan(0);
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
