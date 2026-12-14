import { expect, test, type Page } from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { SignInPage } from "../../pages/auth/sign-in.page";
import {
  importPanelCsv,
  preparePanelForm,
  signInForAudience,
} from "../../utils/audience-import-api";
import { e2eCredentials } from "../../utils/screen-out-api";

const SAMPLE = "cedar-grove-pulse.csv";
const SAMPLE_5000 = "cedar-grove-pulse-5000.csv";

async function openAudience(page: Page, formId: string): Promise<void> {
  const credentials = e2eCredentials()!;
  const signIn = new SignInPage(page);
  await signIn.performSignInFlow(credentials.email, credentials.password);
  await page.goto(`/forms/${formId}/audience`);
}

/** Every server action call the page makes from now on; the import is the only one the wizard sends. */
function recordServerActions(page: Page): string[] {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      calls.push(request.url());
    }
  });
  return calls;
}

/** The rows the host imports at most; larger when the API runs imports in the background. */
async function hostMaxRows(api: EndatixApi): Promise<number> {
  const settings = await api.audience.getSettings();
  if (!settings.success) {
    throw new Error(`Read audience settings failed: ${settings.error.message}`);
  }
  return settings.data.importLimits.maxRows;
}

/** A one-column file with one person more than the host imports; the row count is checked first. */
function oneRowOverTheCap(maxRows: number): Buffer {
  const rows = Array.from(
    { length: maxRows + 1 },
    (_, index) => `CG-OVER-CAP-${index + 1}`,
  );
  return Buffer.from(`external_id\n${rows.join("\n")}\n`, "utf8");
}

test.describe("Participants panel CSV", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(180_000);

  test.beforeEach(() => {
    // Live Hub/API session; CI without E2E_EMAIL / E2E_PASSWORD has nothing to call.
    test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
  });

  test("the wizard imports the Cedar Grove Pulse sample", async ({ page }) => {
    const api = await signInForAudience();
    if (!api) {
      throw new Error("E2E sign-in failed");
    }
    const form = await preparePanelForm(api, "Cedar Grove Pulse UI", SAMPLE);
    try {
      await openAudience(page, form.formId);
      await page.getByRole("button", { name: "Import CSV" }).click();
      await page
        .getByLabel("CSV file")
        .setInputFiles(`e2e/fixtures/audience/${SAMPLE}`);
      await expect(
        page.getByText(`${SAMPLE}: 20 rows, 12 columns.`),
      ).toBeVisible();

      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByText(/Suggested from its name/)).toBeVisible();
      await expect(
        page.getByText("11 mapped, 0 to create, 0 ignored"),
      ).toBeVisible();

      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Import 20 rows" }).click();

      await expect(
        page.getByText("Import finished", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/20 added/)).toBeVisible();
      await page.getByRole("button", { name: "Done" }).click();
      await expect(page.getByText("CG-000001-01")).toBeVisible();
    } finally {
      await form.cleanup();
    }
  });

  test("the wizard refuses a file over the host's row limit and sends nothing", async ({
    page,
  }) => {
    const api = await signInForAudience();
    if (!api) {
      throw new Error("E2E sign-in failed");
    }
    const maxRows = await hostMaxRows(api);
    const form = await preparePanelForm(api, "Cedar Grove Pulse cap", SAMPLE);
    try {
      await openAudience(page, form.formId);
      // The page reads the current import on load. That POST is not the wizard.
      await page.getByRole("button", { name: "Import CSV" }).waitFor();
      await page.waitForLoadState("networkidle");
      const actions = recordServerActions(page);
      await page.getByRole("button", { name: "Import CSV" }).click();
      await page.getByLabel("CSV file").setInputFiles({
        name: "over-the-cap.csv",
        mimeType: "text/csv",
        buffer: oneRowOverTheCap(maxRows),
      });

      const rows = (maxRows + 1).toLocaleString("en-US");
      const cap = maxRows.toLocaleString("en-US");
      await expect(
        page.getByText(
          `The file has ${rows} rows. Import up to ${cap} at a time`,
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Continue" }),
      ).toBeDisabled();
      expect(actions).toEqual([]);
    } finally {
      await form.cleanup();
    }
  });

  test("Cedar Grove Pulse imports 20 rows and shows a participant", async ({
    page,
  }) => {
    const api = await signInForAudience();
    if (!api) {
      throw new Error("E2E sign-in failed");
    }
    const panel = await importPanelCsv(api, "Cedar Grove Pulse", SAMPLE);
    try {
      expect(panel.result.rejectedCount).toBe(0);
      expect(panel.result.createdCount).toBe(20);
      const people = await api.audience.listPeople(panel.formId, {
        page: 1,
        pageSize: 50,
      });
      expect(people.success).toBe(true);
      if (people.success) {
        expect(people.data.totalRecords).toBe(20);
        expect(
          people.data.items.some(
            (person) => person.identifier === "CG-000001-01",
          ),
        ).toBe(true);
      }

      await openAudience(page, panel.formId);
      const imported = page.getByRole("row", { name: /CG-000001-01/ });
      await expect(imported).toBeVisible();
      await expect(imported).toContainText("3 to 4 people");
    } finally {
      await panel.cleanup();
    }
  });

  test("the 5,000-row sample imports in full", async () => {
    const api = await signInForAudience();
    if (!api) {
      throw new Error("E2E sign-in failed");
    }
    const panel = await importPanelCsv(
      api,
      "Cedar Grove Pulse 5000",
      SAMPLE_5000,
    );
    try {
      expect(panel.result.rejectedCount).toBe(0);
      expect(panel.result.createdCount).toBe(5000);
      const people = await api.audience.listPeople(panel.formId, {
        page: 1,
        pageSize: 1,
      });
      expect(people.success).toBe(true);
      if (people.success) {
        expect(people.data.totalRecords).toBe(5000);
      }
    } finally {
      await panel.cleanup();
    }
  });
});
