import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { SignInPage } from "../../pages/auth/sign-in.page";
import { publishE2eForm } from "../../utils/form-api";
import { pdfText } from "../../utils/pdf-text";
import {
  e2eCredentials,
  releaseE2eForms,
  signInE2eApi,
} from "../../utils/screen-out-api";

// HTML choice labels and image-only drag-categorize labels: Submission Details renders them
// (endatix-hub#1582, #1593) and the PDF names an image-only label by its alt text (#1603).
async function pngData(background: string) {
  const png = await sharp({
    create: { width: 60, height: 40, channels: 3, background },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function definition() {
  return {
    pages: [
      {
        name: "page1",
        elements: [
          {
            type: "checkbox",
            name: "habitat",
            title: "Habitat",
            choices: [
              { value: "kelp", text: "<b>Bold</b> kelp" },
              { value: "reef", text: "Reef" },
            ],
          },
          {
            type: "dragcategorize",
            name: "sorting",
            title: "Sort the items",
            choices: [
              {
                value: "item_1",
                text: `<img src="${await pngData("#f5a623")}" alt="Sunrise">`,
              },
              { value: "item_2", text: "<b>Bold caption</b>" },
            ],
            zones: [
              {
                value: "zone_a",
                text: `<img src="${await pngData("#2a7")}" alt="Recycling bin">`,
              },
              { value: "zone_b", text: "Zone B" },
            ],
          },
        ],
      },
    ],
  };
}

const answer = {
  habitat: ["kelp"],
  sorting: { zone_a: ["item_1"], zone_b: ["item_2"] },
};

test.describe("Rich choice labels in a submission", () => {
  // Local runs without Hub credentials skip; CI sets E2E_EMAIL and E2E_PASSWORD.
  test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
  test.describe.configure({ mode: "default" });

  let api: EndatixApi;
  let formId: string;
  let submissionId: string;
  let failed = false;

  test.beforeAll(async () => {
    api = await signInE2eApi();
    formId = await publishE2eForm(api, {
      name: `Rich choice labels ${Date.now()}`,
      definitionJson: JSON.stringify(await definition()),
      isPublic: false,
      limitOnePerUser: false,
    });
    const submission = await api.post<{ id: string }>(
      `/forms/${formId}/submissions`,
      { jsonData: JSON.stringify(answer), isComplete: true },
    );
    if (!submission.success)
      throw new Error(`Create submission failed: ${submission.error.message}`);
    submissionId = submission.data.id;
  });

  test.beforeEach(async ({ page }) => {
    test.info().annotations.push({ type: "formId", description: formId });
    const { email, password } = e2eCredentials()!;
    await new SignInPage(page).performSignInFlow(email, password);
  });

  test.afterEach(({}, testInfo) => {
    failed ||= testInfo.status !== testInfo.expectedStatus;
  });

  test.afterAll(async () => {
    if (formId) await releaseE2eForms(api, [formId], failed);
  });

  async function openDetails(page: Page) {
    await page.goto(`/forms/${formId}/submissions/${submissionId}`);
    const main = page.locator("main");
    await expect(
      main.getByRole("heading", { name: "Sort the items" }),
    ).toBeVisible();
    return main;
  }

  test("Submission Details renders an HTML choice label as formatted text", async ({
    page,
  }) => {
    const main = await openDetails(page);
    const habitat = main
      .locator("article")
      .filter({ has: page.getByRole("heading", { name: "Habitat" }) });
    await expect(habitat.locator("b", { hasText: /^Bold$/ })).toBeVisible();
    await expect(habitat.getByText("Bold kelp")).toBeVisible();
    await expect(main.getByText("<b>", { exact: false })).toHaveCount(0);
  });

  test("Submission Details shows image-only drag-categorize labels", async ({
    page,
  }) => {
    const main = await openDetails(page);
    await expect(main.getByRole("img", { name: "Sunrise" })).toBeVisible();
    await expect(
      main.getByRole("img", { name: "Recycling bin" }),
    ).toBeVisible();
    await expect(main.getByText("item_1")).toHaveCount(0);
  });

  test("the submission PDF names image-only labels by their alt text", async ({
    page,
  }) => {
    const pdf = await page.request.get(
      `/api/public/v0/forms/${formId}/submissions/${submissionId}/export-pdf`,
    );
    expect(pdf.ok(), `PDF export (${pdf.status()})`).toBe(true);
    const text = pdfText(await pdf.body());
    expect(text).toContain("Recycling bin");
    expect(text).toContain("Sunrise");
    expect(text).toContain("Bold caption");
    expect(text).not.toContain("item_1");
  });
});
