import { expect, test, type Page } from "@playwright/test";
import { admin, customerId, failedId, setupAdmin, ticketId, tickets, work } from "./admin-fixture";

setupAdmin();
const detail = "/support-tickets/" + ticketId;
const api = "**/api/admin" + detail;

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [1366, 390]) {
  test.describe("Support at " + width, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: width < 600, isMobile: width < 600 });
    test("jump by ticket number or search by subject across statuses", async ({ page }) => {
      await page.getByRole("button", { name: "Search admin" }).click();
      const search = page.getByRole("combobox");
      await search.fill("#820fa910");
      await expect(page.getByRole("option")).toContainText("Ticket #820fa910");
      await page.getByRole("button", { name: "Tickets", exact: true }).click();
      await search.fill("Update my address");
      await expect(page.getByRole("option")).toContainText("Closed");
      await fits(page);
      await search.press("Enter");
      await expect(page.getByText(/Reopen this ticket/)).toBeVisible();
    });

    test("Today, triage filters, record context, draft and return", async ({ page }) => {
      const link = (name: RegExp) => page.getByRole("link", { name });
      await link(/Open support tickets/).click();
      await expect(page).toHaveURL(/status=open/);
      await expect(page.locator("[data-queue-record]")).toHaveCount(3);
      await link(/^My tickets$/).click();
      await expect(link(/Two pending charges/)).toBeVisible();
      await link(/^Unassigned$/).click();
      // The filter panel belongs to the view: opening it before the view loads loses it.
      await expect(page).toHaveURL(/owner=unassigned/);
      await page.getByText("Filters", { exact: true }).click();
      await page.getByRole("combobox", { name: "Category" }).selectOption("user_report");
      await page.getByRole("searchbox", { name: "Find a ticket" }).fill("sam");
      await fits(page);
      await page.getByRole("button", { name: "Apply filters" }).click();
      await expect(page.locator("[data-queue-record]")).toHaveCount(1);
      await expect(page).toHaveURL(/owner=unassigned/);
      const queue = page.url();
      const first = link(/Asked to pay/);
      await first.click();
      const reply = page.getByLabel("Reply to requester");
      await reply.fill("Checking this for you.");
      await page.getByLabel("Private note").fill("Only staff can see this");
      for (const related of [/Requester ·/, /Booking #db50/]) {
        await link(related).click();
        await link(/← Ticket #820fa910/).click();
        await expect(reply).toHaveValue("Checking this for you.");
        await expect(page.getByLabel("Private note")).toHaveValue("Only staff can see this");
      }
      await link(/Activity log/).click();
      await expect(page).toHaveURL(new RegExp("ticketId=" + ticketId));
      await expect(link(/^#820fa910$/)).toHaveAttribute("href", detail);
      await link(/Return to ticket/).click();
      await expect(reply).toHaveValue("Checking this for you.");
      await link(/← Support tickets/).click();
      await expect(page).toHaveURL(queue);
      await expect(first).toBeFocused();
      await fits(page);
    });

    test("separate reply, triage and closing actions", async ({ page }) => {
      await page.goto("/support-tickets");
      await page.getByRole("link", { name: /Asked to pay/ }).click();
      const writes: unknown[] = [];
      const item = tickets[0];
      const body = "Thanks for reporting this. We’re checking your booking.";
      const internalNote = "Discuss with the safety team.";
      await page.route(api + "/replies", route => {
        writes.push(route.request().postDataJSON());
        item.revision++;
        item.replies.push({ id: "r1", body, authorUserId: admin.id, createdAt: item.updatedAt });
        return route.fulfill({ json: item });
      });
      await page.route(api, route => {
        const { expectedRevision, ...patch } = route.request().postDataJSON();
        writes.push({ expectedRevision, ...patch });
        Object.assign(item, patch, { revision: item.revision + 1 });
        return route.fulfill({ json: item });
      });
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      if (width < 600) await page.getByRole("link", { name: "Manage ticket" }).tap();
      await button("Assign to me").click();
      const status = page.getByRole("combobox", { name: "Status" });
      await status.selectOption("in_progress");
      await page.getByRole("combobox", { name: "Priority" }).selectOption("medium");
      await page.getByLabel("Private note").fill(internalNote);
      await page.getByLabel("Reply to requester").fill(body);
      await button("Preview reply").click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("sam.rivera@example.test");
      await expect(dialog).not.toContainText(internalNote);
      await expect(dialog).not.toContainText(item.reportedEmail!);
      await fits(page);
      await button("Go back").click();
      expect(writes).toEqual([]);
      await button("Preview reply").click();
      await button("Send reply").click();
      await expect(page.getByText(/Reply sent in-app/)).toBeVisible();
      await expect(page.getByLabel("Reply to requester")).toHaveValue("");
      await expect(page.getByRole("article").last()).toContainText(body);
      await button("Save changes").click();
      await expect(page.getByText(/Ticket saved/)).toBeVisible();
      expect(writes).toEqual([{ body, expectedRevision: 1 },
        { assignedToUserId: admin.id, status: "in_progress", priority: "medium", internalNote, expectedRevision: 2 }]);
      await status.selectOption("closed");
      await button("Save changes").click();
      await expect(dialog).toContainText("No message will be sent");
      await button("Confirm changes").click();
      await expect(page.getByText(/Reopen this ticket/)).toBeVisible();
      expect(writes[2]).toEqual({ status: "closed", expectedRevision: 3 });
      await fits(page);
      await page.getByRole("link", { name: /Next ticket/ }).click();
      await expect(page.getByRole("heading", { name: /Two pending charges/ })).toBeVisible();
    });
  });
}

test("stale changes require a comparison and keep the pending note", async ({ page }) => {
  await page.goto(detail);
  const note = page.getByLabel("Private note");
  await note.fill("I checked the booking.");
  const save = page.getByRole("button", { name: "Save changes" });
  await page.route(api, route => {
    if (route.request().method() === "GET") return route.continue();
    tickets[0].revision++;
    tickets[0].internalNote = "Updated by another operator";
    return route.fulfill({ status: 409, json: { message: "Stale" } });
  });
  await save.click();
  await page.getByRole("button", { name: "Check latest version" }).click();
  await expect(page.getByText(/Saved private note · Updated by another operator/)).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "Keep my edits for review" }).click();
  await expect(note).toHaveValue("I checked the booking.");
  await expect(save).toBeEnabled();
  await page.getByRole("button", { name: "Reset edits" }).click();
  await expect(note).toHaveValue("Updated by another operator");
});

test("check uncertain delivery before sending again", async ({ page }) => {
  await page.goto(detail);
  const body = "Checking for you";
  await page.getByLabel("Reply to requester").fill(body);
  await page.route(api + "/replies", route => {
    tickets[0].revision++;
    tickets[0].replies.push({ id: "sent", body, authorUserId: admin.id, createdAt: tickets[0].createdAt });
    return route.fulfill({ status: 503, json: { message: "Connection lost" } });
  });
  await page.getByRole("button", { name: "Preview reply" }).click();
  await page.getByRole("button", { name: "Send reply" }).click();
  await page.getByRole("button", { name: "Check latest version" }).click();
  await expect(page.getByText(/already in the conversation/)).toBeVisible();
  await expect(page.getByLabel("Reply to requester")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Preview reply" })).toBeDisabled();
});

test("profile and booking scope, empty results and load failure at 360", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [path, scope] of [["users/" + customerId, "userId=" + customerId], ["bookings/" + failedId, "bookingId=" + failedId]]) {
    await page.goto("/" + path);
    await page.getByRole("link", { name: /Support tickets ↗/ }).click();
    await expect(page).toHaveURL(new RegExp(scope));
    await expect(page.locator("[data-queue-record]")).toHaveCount(1);
    await fits(page);
  }
  await page.getByRole("searchbox", { name: "Find a ticket" }).fill("nothing here");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No matching tickets")).toBeVisible();
  work.failure = "support-tickets";
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(/support tickets/i);
  await fits(page);
});
