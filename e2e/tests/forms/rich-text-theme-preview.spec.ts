import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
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
const dataListLabel = "<em>Kelp</em> forest";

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

async function expectDataListChoices(page: Page) {
  const shown = page.locator(".sd-question:visible").filter({ hasText: "Habitat list" });
  await shown.locator(".sd-dropdown").click();
  const item = page.getByRole("option", { name: "Kelp forest" });
  await expect(item.locator("em")).toHaveText("Kelp");
  await page.keyboard.press("Escape");
}

/** A form whose dropdown takes its choices from a new data list with one rich label. */
async function publishDataListForm(api: EndatixApi, dataListId: string) {
  const items = await api.dataLists.replaceItems(dataListId, [{ value: "kelp", labels: { default: dataListLabel } }]);
  if (!items.success) throw new Error(items.error.message);
  const listQuestion = { type: "dropdown", name: "habitat_list", title: "Habitat list", edxDataListId: dataListId, choicesLazyLoadEnabled: true };
  const formId = await publishE2eForm(api, {
    name: `Theme preview data list ${Date.now()}`,
    definitionJson: JSON.stringify({ pages: [{ name: "page", elements: [listQuestion] }] }),
    isPublic: false,
    limitOnePerUser: false,
  });
  test.info().annotations.push({ type: "formId", description: formId });
  return formId;
}

test("renders rich data-list choices in the Themes tab preview as in the Preview tab", async ({ page }) => {
  test.setTimeout(120_000);
  const api = await signInE2eApi();
  const list = await api.dataLists.create({ name: `Theme preview list ${randomUUID()}` });
  if (!list.success) throw new Error(list.error.message);
  const formIds: string[] = [];
  try {
    formIds.push(await publishDataListForm(api, list.data.id));
    const { email, password } = e2eCredentials()!;
    await new SignInPage(page).performSignInFlow(email, password);
    await page.goto(`/forms/${formIds[0]}/design`);
    await page.locator(".svc-question__content").first().waitFor();

    await openTab(page, "Preview");
    await expectDataListChoices(page);

    await openTab(page, "Themes");
    await expectDataListChoices(page);
  } finally {
    await Promise.all(formIds.map((formId) => api.forms.delete(formId)));
    await api.dataLists.delete(list.data.id);
  }
});
