import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const root = process.cwd();
const shots = (name: string) => path.join(root, "docs/screenshots", name);
const fixture = (p: string) => path.join(root, p);

async function fill(page: Page, label: string | RegExp, value: string) {
  const input = page.getByLabel(label, { exact: typeof label === "string" });
  await input.fill(value);
}

test("public example: verify terms, trace a citation, price the insurance cap, print the briefing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Review an earnout agreement" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload agreement PDF" })).toBeVisible();
  await page.screenshot({ path: shots("1-start.png") });

  await page.getByRole("button", { name: "Try a public agreement" }).click();
  await expect(page.getByTestId("scope-line")).toContainText("First-period EBITDA payout before cross-period adjustments");
  await expect(page.getByText("Preverified example data")).toBeVisible();
  await expect(page.getByTestId("value-lowerThreshold")).toHaveText("$3,600,000");
  await expect(page.getByTestId("value-target")).toHaveText("$4,000,000");
  await expect(page.getByTestId("value-maxPayout")).toHaveText("$2,625,000");
  await expect(page.getByText("Calculator reproduces the agreement's worked example: $3,920,000 EBITDA pays $2,100,000")).toBeVisible();
  await expect(page.getByTestId("verification-stats")).toContainText("22 of 22 quotations");

  // Citation opens the passage beside the table, highlighted on the cited page.
  await page.locator('tr[data-term="lowerThreshold"]').getByRole("button", { name: "p. 13" }).click();
  await expect(page.getByText("Agreement · page 13")).toBeVisible();
  await expect(page.getByTestId("source-text").locator("mark")).toContainText("but equals or exceeds $3,600,000");
  await page.screenshot({ path: shots("2-verify-terms.png"), fullPage: false });

  // Adviser override is visibly marked, then reverted.
  await page.locator('tr[data-term="target"]').getByRole("button", { name: "Edit" }).click();
  await fill(page, "Target value", "4,100,000");
  await page.getByRole("button", { name: "Save override" }).click();
  await expect(page.locator('tr[data-term="target"]').getByText("Adviser override")).toBeVisible();
  await expect(page.getByText("Includes adviser overrides").first()).toBeVisible();
  await page.locator('tr[data-term="target"]').getByRole("button", { name: "Revert" }).click();
  await expect(page.getByTestId("value-target")).toHaveText("$4,000,000");

  await page.getByRole("button", { name: "Continue to the buyer's plan" }).click();
  await expect(page.getByLabel("What does the buyer need to be able to do after closing?")).toHaveValue(/group insurance policy/);
  await expect(page.getByText("Preverified example options")).toBeVisible();
  await expect(page.getByTestId("option-0").getByTestId("priced")).toContainText("would increase the first-period payout by $262,500");
  await expect(page.getByTestId("option-1")).toContainText("does not change the payout formula, so no payout difference is calculated");

  await page.getByRole("button", { name: "Open the briefing" }).click();
  const finding = page.getByTestId("finding");
  await expect(finding).toHaveText(
    "Capping qualifying insurance charges at $40,000 would increase the first-period payout by $262,500 if the full $80,000 charge would otherwise qualify. If the current clause excludes the charge, the cap adds $0.",
  );
  const table = page.getByTestId("comparison");
  await expect(table).toContainText("Existing terms: insurance excluded$80,000$0$4,000,000$2,625,000");
  await expect(table).toContainText("Existing terms: full insurance qualifies$80,000$80,000$3,920,000$2,100,000");
  await expect(table).toContainText("Proposed terms: full insurance qualifies, deduction capped at $40,000$80,000$40,000$3,960,000$2,362,500");
  await expect(page.getByTestId("scope")).toContainText("First-period EBITDA payout before cross-period adjustments");
  await page.getByRole("button", { name: "Close source" }).click();
  await page.screenshot({ path: shots("3-briefing.png"), fullPage: true });
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.screenshot({ path: shots("4-briefing-print.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.pdf({ path: shots("briefing-print.pdf"), format: "A4", printBackground: true, preferCSSPageSize: true });
  const { getDocumentProxy } = await import("unpdf");
  const printed = await getDocumentProxy(new Uint8Array(fs.readFileSync(shots("briefing-print.pdf"))));
  expect(printed.numPages).toBe(1);
  await page.emulateMedia({ media: "screen" });

  // Changing an assumption recalculates instantly (no network call).
  let calls = 0;
  page.on("request", (r) => r.url().includes("/api/") && calls++);
  await fill(page, "Actual insurance charge allocated", "30,000");
  await expect(finding).toContainText("would not change the first-period payout: the $30,000 charge is already within the cap");
  await expect(page.getByTestId("uplift")).toHaveText("$0");
  await fill(page, "Actual insurance charge allocated", "80,000");
  await fill(page, "Earnout EBITDA before the charge", "4,500,000");
  await expect(finding).toContainText("payout is at the maximum of $2,625,000 either way");
  await fill(page, "Earnout EBITDA before the charge", "4,000,000");
  await expect(page.getByTestId("uplift")).toHaveText("+$262,500");
  expect(calls).toBe(0);

  // Editing the proposed wording marks dependent figures for review.
  await page.getByLabel("Proposed wording", { exact: true }).fill("provided further that insurance costs allocated shall not exceed $30,000.");
  await expect(page.getByText("Wording edited: figures need review")).toBeVisible();

  // Moving to the source and back keeps the work.
  await page.getByRole("button", { name: "p. 11" }).first().click();
  await expect(page.getByText("Agreement · page 11")).toBeVisible();
  await page.getByRole("button", { name: "1. Verify terms" }).click();
  await page.getByRole("button", { name: "3. Briefing" }).click();
  await expect(page.getByLabel("Proposed wording", { exact: true })).toHaveValue(/\$30,000/);

});

test("upload B: an unfamiliar supported agreement runs through extraction, verification and pricing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Test mode: uploads use recorded model responses")).toBeVisible();
  await page.getByLabel("Agreement PDF").setInputFiles(fixture("fixtures/public/B-techprecision-doerfer-2023-stock-purchase-agreement.pdf"));
  await expect(page.getByTestId("scope-line")).toContainText("Covered Period EBITDA payout", { timeout: 60_000 });
  await expect(page.getByText("Test mode: recorded model output")).toBeVisible();
  await expect(page.getByTestId("value-lowerThreshold")).toHaveText("$11,175,000");
  await expect(page.getByTestId("value-target")).toHaveText("$14,100,000");
  await expect(page.getByText("Calculator reproduces the agreement's worked example: $12,250,000 EBITDA pays $9,188,034.19")).toBeVisible();
  await expect(page.getByText("Which reading should the calculation use?")).toBeVisible();
  await page.locator('tr[data-term="target"]').getByRole("button", { name: "p. 16" }).click();
  await expect(page.getByTestId("source-text").locator("mark")).toContainText("“EBITDA Cap” means fourteen million");
  await expect(page.getByRole("link", { name: "Open the PDF at page 16" })).toBeVisible();
  await page.screenshot({ path: shots("5-upload-b-terms.png") });

  await page.getByRole("button", { name: "Continue to the buyer's plan" }).click();
  await fill(page, "What does the buyer need to be able to do after closing?", "Move the company onto the buyer's group insurance policy and allocate $80,000 of the premium to it.");
  await fill(page, "Option the buyer has already rejected (optional)", "Exclude all insurance costs from EBITDA.");
  await fill(page, "Earnout EBITDA before the charge", "13,000,000");
  await fill(page, "Charge the buyer would allocate (actual expense)", "80,000");
  await page.getByRole("button", { name: "Suggest options" }).click();
  await expect(page.getByTestId("option-0").getByTestId("priced")).toContainText("would increase the covered period payout by $341,880.35");
  await page.getByRole("button", { name: "Open the briefing" }).click();
  await expect(page.getByTestId("uplift")).toHaveText("+$341,880.35");
  await page.screenshot({ path: shots("6-upload-b-briefing.png"), fullPage: true });
});

test("upload C: different structure with redacted targets shows no payout", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Agreement PDF").setInputFiles(fixture("fixtures/public/C-mitek-icar-2017-share-purchase-agreement-redacted.pdf"));
  await expect(page.getByText("No payout will be calculated for this agreement yet.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("value-target")).toHaveText("—");
  await expect(page.locator('tr[data-term="target"]')).toContainText("Redacted");
  await expect(page.getByText(/target is redacted in this copy of the agreement/).first()).toBeVisible();
  await page.screenshot({ path: shots("7-upload-c-blocked.png") });
});

test("unrelated and image-only uploads fail with actionable messages", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Agreement PDF").setInputFiles(fixture("fixtures/synthetic/unrelated-maintenance-agreement-with-injection.pdf"));
  await expect(page.locator(".notice-bad[role=alert]")).toContainText("No earnout or contingent consideration wording was found");
  await expect(page).toHaveURL(/\/$/);
  await page.getByLabel("Agreement PDF").setInputFiles(fixture("fixtures/synthetic/image-only-scan.pdf"));
  await expect(page.locator(".notice-bad[role=alert]")).toContainText("Run OCR");
  await expect(page.getByRole("button", { name: "Choose another file" })).toBeVisible();
});
