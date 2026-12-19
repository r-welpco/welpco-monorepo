import { expect, test, type Page } from "@playwright/test";
import { finance, setupAdmin } from "./admin-fixture";

setupAdmin();

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const width of [1366, 390]) {
  test(`refund amendment confirms only the displayed amount at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const submissions: unknown[] = [];
    await page.route("**/refund/accept-confirmed", route => {
      submissions.push(route.request().postDataJSON());
      return route.fulfill({ status: 409, json: { message: "The confirmed refund changed. Refresh the case." } });
    });
    await page.goto("/disputes/exception-case");
    await page.getByRole("button", { name: "Record 70.45 CAD as the decision" }).click();
    expect(submissions).toEqual([]);
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText(/The confirmed refund changed/)).toBeVisible();
    expect(submissions).toEqual([{ expectedConfirmedCents: 7045 }]);
    await fits(page);
  });

  test(`case review, partial recovery and audit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/disputes/case-2");
    await expect(page.getByRole("link", { name: "Sam Rivera" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Open file 1/ })).toBeVisible();
    await page.getByRole("link", { name: "Go to decision" }).click();
    await page.getByLabel("Internal notes").fill("Verify with the customer");
    page.once("dialog", d => d.dismiss());
    await page.getByRole("link", { name: "Open booking" }).click();
    await expect(page.getByLabel("Internal notes")).toHaveValue("Verify with the customer");
    await page.getByLabel("Internal notes").clear();
    await fits(page);
    await page.goto("/disputes/pending-case");
    await expect(page.getByRole("complementary", { name: "Decision" }).getByText(/Some funds are already confirmed/)).toBeVisible();
    await expect(page.getByRole("main").getByText(/Confirmed 20.00 CAD of 60.00 CAD/)).toBeVisible();
    await page.goto("/disputes/recovery-case");
    await expect(page.getByRole("complementary", { name: "Decision" }).getByText("Still to recover")).toBeVisible();
    await expect(page.getByRole("main").getByText(/Outstanding 35.00 CAD/)).toBeVisible();
    await fits(page);
    await page.getByRole("link", { name: "Case audit log" }).click();
    await expect(page.getByText("dispute · refund decision")).toBeVisible();
    await expect(page.getByRole("link", { name: "recovery-case" })).toBeVisible();
    await fits(page);
  });

  test(`batch exclusions, confirmed amount and lost response at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const submissions: unknown[] = [];
    await page.route("**/batch-14/approve", route => {
      submissions.push(route.request().postDataJSON());
      finance.status = "completed";
      return route.abort();
    });
    await page.goto("/payouts");
    await fits(page);
    await page.getByRole("link", { name: "Review batch-14" }).click();
    await expect(page.getByText(/Stripe onboarding incomplete/)).toBeVisible();
    await fits(page);
    const details = page.getByRole("button", { name: "Details" }).first();
    await details.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await fits(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(details).toBeFocused();
    await page.getByRole("button", { name: "Review transfers" }).click();
    await expect(page.getByText(/65.00 CAD stays pending/)).toBeVisible();
    await page.getByRole("button", { name: "Approve and send 210.00 CAD" }).dblclick();
    await expect(page.getByText(/Recorded status is now completed/)).toBeVisible();
    expect(submissions).toEqual([{ reviewKey: "review-1" }]);
    await page.getByRole("button", { name: "Load latest batch" }).click();
    await expect(page.getByText("Transferred", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Left pending at approval")).toBeVisible();
    await fits(page);
    await page.getByRole("link", { name: "Batch audit log" }).click();
    await expect(page.getByText("payout batch · approve")).toBeVisible();
    await expect(page.getByRole("link", { name: "batch-14" })).toBeVisible();
  });
}

test("concurrent review, unknown submission and partial transfer results", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/payouts/batch-14");
  finance.key = "review-2";
  const review = page.getByRole("button", { name: "Review transfers" });
  await review.click();
  await expect(page.getByText(/The batch changed/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Approve and send/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Load latest batch" }).click();
  await review.click();
  let calls = 0;
  await page.route("**/batch-14/approve", route => {
    calls++;
    finance.unavailable = true;
    return route.abort();
  });
  await page.getByRole("button", { name: /Approve and send/ }).click();
  await expect(page.getByText(/Outcome unknown/)).toBeVisible();
  await expect(review).toHaveCount(0);
  finance.unavailable = false;
  finance.status = "partial";
  await page.getByRole("button", { name: "Check recorded outcome" }).click();
  await page.getByRole("button", { name: "Load latest batch" }).click();
  await expect(page.getByText("Insufficient balance")).toBeVisible();
  await expect(page.getByText("Transferred", { exact: true })).toHaveCount(1);
  await expect(review).toHaveCount(0);
  expect(calls).toBe(1);
  await fits(page);
});

for (const concurrent of [true, false]) {
  test(concurrent ? "another operator resolved the case" : "case decision persisted after disconnect", async ({ page }) => {
    let calls = 0;
    await page.route("**/case-2/resolution", route => {
      calls++;
      finance.caseClosed = true;
      return route.abort();
    });
    await page.goto("/disputes/case-2");
    await page.getByLabel("Resolution type").selectOption("refund");
    await page.getByRole("button", { name: "Review decision" }).click();
    finance.caseClosed = concurrent;
    await page.getByRole("button", { name: /Record CAD/ }).click();
    await expect(page.getByRole("complementary", { name: "Decision" }).getByText(/Some funds are already confirmed/)).toBeVisible();
    await expect(page.getByLabel("Resolution type")).toHaveCount(0);
    expect(calls).toBe(concurrent ? 0 : 1);
  });
}

test("a lost case response stays locked until the outcome can be retrieved", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/disputes/case-2");
  let sent = 0;
  await page.route("**/api/disputes/case-2", r => sent ? r.abort() : r.continue());
  await page.route("**/case-2/resolution", r => {
    sent++;
    finance.caseClosed = true;
    return r.abort();
  });
  await page.getByLabel("Resolution type").selectOption("partial_refund");
  await page.getByLabel("Partial refund amount").fill("60");
  await page.getByRole("button", { name: "Review decision" }).click();
  await expect(page.getByText(/Draft CAD.*60.00/)).toBeVisible();
  await page.getByRole("button", { name: /Record CAD/ }).click();
  await expect(page.getByText(/Submission uncertain/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Record CAD/ })).toHaveCount(0);
  await page.unroute("**/api/disputes/case-2");
  await page.getByRole("button", { name: "Check recorded outcome" }).click();
  await expect(page.getByRole("complementary", { name: "Decision" }).getByText(/Some funds are already confirmed/)).toBeVisible();
  expect(sent).toBe(1);
});

test("failed and active runs never offer approval", async ({ page }) => {
  for (const status of ["failed", "executing"]) {
    finance.status = status;
    await page.goto("/payouts/batch-14");
    await expect(page.getByText(status, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Review transfers|Approve and send|Resume transfers/ })).toHaveCount(0);
  }
});
