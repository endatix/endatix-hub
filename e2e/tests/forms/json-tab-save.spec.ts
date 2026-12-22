import { expect, test, type Page } from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { SignInPage } from "../../pages/auth/sign-in.page";
import { releaseE2eForms } from "../../utils/e2e-form-release";
import {
  expectJsonEditorText,
  openJsonTab,
  pasteIntoJsonEditor,
  selectInJsonEditor,
} from "../../utils/json-tab";
import { runE2eForms } from "../../utils/run-e2e-form";
import { e2eCredentials, signInE2eApi } from "../../utils/screen-out-api";

type OpenDesigner = { page: Page; api: EndatixApi; formId: string };

function definition(title: string) {
  return JSON.stringify(
    {
      pages: [
        {
          name: "page1",
          elements: [{ type: "text", name: "question", title }],
        },
      ],
    },
    null,
    2,
  );
}

async function expectCleanEditor(page: Page, title: string) {
  await expectJsonEditorText(page, title);
  await expect(page.getByText("Json modified", { exact: true })).toBeHidden();
}

/** Save writes the form's draft; the live form keeps its first definition until a publish. */
async function expectOnlyDraftHas(
  { api, formId }: OpenDesigner,
  title: string,
) {
  const draft = await api.forms.drafts.get(formId);
  if (!draft.success) throw new Error(draft.error.message);
  expect(JSON.parse(draft.data.jsonData)).toEqual(
    JSON.parse(definition(title)),
  );
  const live = await api.get<{ jsonData: string }>(
    `/forms/${formId}/definition`,
  );
  if (!live.success) throw new Error(live.error.message);
  expect(JSON.parse(live.data.jsonData)).toEqual(
    JSON.parse(definition("Original")),
  );
}

async function saveAndReloadJson(target: OpenDesigner, title: string) {
  const { page } = target;
  await expect(page.getByText("Json modified", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectOnlyDraftHas(target, title);
  await page.reload();
  await expectCleanEditor(page, `"${title}"`);
}

async function importDefinition(page: Page, title: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "form.json",
    mimeType: "application/json",
    buffer: Buffer.from(definition(title)),
  });
}

async function verifyJsonTabChanges(target: OpenDesigner) {
  const { page } = target;
  await expectCleanEditor(page, "Original");
  await page.getByRole("tab", { name: "Designer", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Designer" })).toBeVisible();
  await openJsonTab(page);
  await expectCleanEditor(page, "Original");
  await importDefinition(page, "First import");
  await saveAndReloadJson(target, "First import");
  // The URL restored the JSON tab; import again without switching tabs.
  await importDefinition(page, "Imported");
  await saveAndReloadJson(target, "Imported");
  // Select the title; only the browser keypress changes the text.
  await selectInJsonEditor(page, "Imported");
  await expectCleanEditor(page, "Imported");
  await page.keyboard.press("X");
  await saveAndReloadJson(target, "X");
}

async function verifyPastedChanges(target: OpenDesigner) {
  const { page } = target;
  const save = page.getByRole("button", { name: "Save", exact: true });
  for (const title of ["First edit", "Second edit"]) {
    await pasteIntoJsonEditor(page, definition(title), title);
    await save.click();
    const success = page.getByText("Saved", { exact: true });
    await expect(success).toBeVisible();
    await expectOnlyDraftHas(target, title);
    await expect(success).toBeHidden({ timeout: 15_000 });
  }
  await save.click();
  await expect(
    page.getByText("Nothing to save", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expectJsonEditorText(page, "Second edit");
}

test.use({ viewport: { width: 1920, height: 1080 }, actionTimeout: 15000 });

test("opens clean and saves imported, typed and pasted JSON without leaving the editor", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const api = await signInE2eApi();
  const created = await api.forms.create({
    name: `JSON Editor save ${Date.now()}`,
    isEnabled: true,
    formDefinitionJsonData: definition("Original"),
  });
  if (!created.success) throw new Error(created.error.message);
  const { id } = created.data;
  await runE2eForms(
    [id],
    (keep) => releaseE2eForms(api, [id], keep),
    async () => {
      const { email, password } = e2eCredentials()!;
      await new SignInPage(page).performSignInFlow(email, password);
      await page.goto(`/forms/${id}/design`);
      await openJsonTab(page);
      const target = { page, api, formId: id };
      await verifyJsonTabChanges(target);
      await verifyPastedChanges(target);
    },
  );
});
