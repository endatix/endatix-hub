import { expect, test, type Page } from "@playwright/test";
import { SignInPage } from "../../pages/auth/sign-in.page";
import { publishE2eForm } from "../../utils/form-api";
import { e2eCredentials, signInE2eApi } from "../../utils/screen-out-api";

const question = {
  type: "radiogroup",
  name: "habitat",
  title: "<strong>Bold</strong> title",
  description: "<p>One</p><p><br /></p><p>Two</p>",
  choices: [{ value: "kelp", text: "<em>Kelp</em> forest" }],
};
const definition = { pages: [{ name: "page", elements: [question] }] };

async function openTab(page: Page, name: "Preview" | "Themes") {
  await page.locator(".svc-tabbed-menu-item").filter({ hasText: name }).click();
  await expect(page.locator(".svc-tabbed-menu-item--selected")).toHaveText(name);
}

async function expectRichText(page: Page) {
  const shown = page.locator(".sd-question:visible").first();
  await expect(shown.locator(".sd-question__title strong")).toHaveText("Bold");
  await expect(shown.locator(".sd-question__description p")).toHaveCount(3);
  await expect(shown.locator(".sd-item em")).toHaveText("Kelp");
}

test("renders rich text in the Themes tab preview as in the Preview tab", async ({ page }) => {
  test.setTimeout(120_000);
  const api = await signInE2eApi();
  const id = await publishE2eForm(api, {
    name: `Theme preview ${Date.now()}`, definitionJson: JSON.stringify(definition), isPublic: false, limitOnePerUser: false,
  });
  test.info().annotations.push({ type: "formId", description: id });
  try {
    const { email, password } = e2eCredentials()!;
    await new SignInPage(page).performSignInFlow(email, password);
    await page.goto(`/forms/${id}/design`);
    await page.locator(".svc-question__content").first().waitFor();

    await openTab(page, "Preview");
    await expectRichText(page);

    await openTab(page, "Themes");
    await expectRichText(page);
  } finally {
    const deleted = await api.forms.delete(id);
    if (!deleted.success) throw new Error(deleted.error.message);
  }
});
