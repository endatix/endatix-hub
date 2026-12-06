import {
  test,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import type { ApiResult } from "@/lib/endatix-api/shared/api-result";
import { SignInPage } from "../../pages/auth/sign-in.page";
import { configureE2eForm, publishE2eForm } from "../../utils/form-api";
import {
  e2eCredentials,
  releaseE2eForms,
  signInE2eApi,
} from "../../utils/screen-out-api";
import {
  expectSignedStableImages,
  storageHost,
  storageLaunchOptions,
  storedImageMarkup,
  uploadStoredImage,
  type StorageItem,
  type StoredImage,
} from "../../utils/stored-images";

// Stored private images in rich text: a question title and three choice labels. Each surface must read
// them signed-first in a reserved box (endatix-hub#1588, #1601, #1604).
const SIZES = [
  [400, 330],
  [400, 260],
  [300, 400],
  [400, 220],
] as const;
const SURVEY = ".sd-root-modern";
const SURVEY_IMAGES = SIZES.length; // the title and every choice
const DETAILS_IMAGES = 2; // the title and the selected choice

type Fixture = {
  formId: string;
  submissionId: string;
  token: string;
  templateName: string;
  templateId: string;
  signedIn: BrowserContextOptions["storageState"];
};
type Surface = {
  name: string;
  signedIn: boolean;
  scope: string;
  expected: number;
  open: (page: Page, fixture: Fixture) => Promise<unknown>;
};

const SURFACES: Surface[] = [
  {
    name: "public form",
    signedIn: false,
    scope: SURVEY,
    expected: SURVEY_IMAGES,
    open: (page, f) => page.goto(`/share/${f.formId}`),
  },
  {
    name: "Submission Details",
    signedIn: true,
    scope: "main",
    expected: DETAILS_IMAGES,
    open: (page, f) =>
      page.goto(`/forms/${f.formId}/submissions/${f.submissionId}`),
  },
  {
    name: "Template preview",
    signedIn: true,
    scope: `[role="dialog"] ${SURVEY}`,
    expected: SURVEY_IMAGES,
    open: openTemplatePreview,
  },
  {
    name: "submission edit in the Hub",
    signedIn: true,
    scope: SURVEY,
    expected: SURVEY_IMAGES,
    open: (page, f) =>
      page.goto(`/forms/${f.formId}/submissions/${f.submissionId}/edit`),
  },
  {
    name: "submission view by token link",
    signedIn: false,
    scope: SURVEY,
    expected: SURVEY_IMAGES,
    open: (page, f) => page.goto(`/view/${f.formId}?token=${f.token}`),
  },
  {
    name: "submission edit by token link",
    signedIn: false,
    scope: SURVEY,
    expected: SURVEY_IMAGES,
    open: (page, f) => page.goto(`/edit/${f.formId}?token=${f.token}`),
  },
];

async function openTemplatePreview(page: Page, fixture: Fixture) {
  await page.goto("/forms/templates");
  const card = page
    .locator('[data-slot="card"]')
    .filter({ hasText: fixture.templateName });
  await card.getByRole("button", { name: "Preview" }).click();
}

function definition(images: StoredImage[]) {
  const [title, ...choices] = images;
  return {
    pages: [
      {
        name: "page1",
        elements: [
          {
            type: "checkbox",
            name: "brands",
            title: `<p>Pick a brand</p>${storedImageMarkup(title, "Title")}`,
            choices: choices.map((image, i) => ({
              value: `b${i}`,
              text: `${storedImageMarkup(image)}<p><b>Brand ${i + 1}</b></p>`,
            })),
          },
        ],
      },
    ],
  };
}

async function uploadAll(page: Page, item: StorageItem) {
  const images: StoredImage[] = [];
  for (const [i, size] of SIZES.entries()) {
    images.push(
      await uploadStoredImage(page.request, item, { size, hue: i * 60 }),
    );
  }
  return images;
}

type Items = { formId: string; templateId: string; templateName: string };

function must<T>(result: ApiResult<T>, what: string): T {
  if (!result.success)
    throw new Error(`${what} failed: ${result.error.message}`);
  return result.data;
}

const PLACEHOLDER = JSON.stringify({
  elements: [{ type: "text", name: "placeholder" }],
});
const VISIBILITY = { isPublic: true, limitOnePerUser: false };

/** A public form and a template, each with a placeholder definition until its images are stored. */
async function createItems(api: EndatixApi): Promise<Items> {
  const formId = await publishE2eForm(api, {
    name: `Stored images ${Date.now()}`,
    definitionJson: PLACEHOLDER,
    ...VISIBILITY,
  });
  test.info().annotations.push({ type: "formId", description: formId });
  const templateName = `Stored images template ${Date.now()}`;
  const template = must(
    await api.formTemplates.create({
      name: templateName,
      jsonData: PLACEHOLDER,
    }),
    "Create template",
  );
  return { formId, templateId: template.id, templateName };
}

/** Uploads each item's images in its own storage folder, as the Creator does, and saves the definitions. */
async function storeImages(
  api: EndatixApi,
  page: Page,
  { formId, templateId }: Items,
) {
  const form = definition(
    await uploadAll(page, { itemId: formId, itemType: "form" }),
  );
  await configureE2eForm(api, formId, {
    definitionJson: JSON.stringify(form),
    ...VISIBILITY,
  });
  const template = definition(
    await uploadAll(page, { itemId: templateId, itemType: "template" }),
  );
  must(
    await api.formTemplates.partialUpdate(templateId, {
      jsonData: JSON.stringify(template),
    }),
    "Update template",
  );
}

/** A complete submission that selects the first choice, and a token link that views and edits it. */
async function createSubmissionLink(api: EndatixApi, formId: string) {
  const answer = {
    jsonData: JSON.stringify({ brands: ["b0"] }),
    isComplete: true,
  };
  const submission = must(
    await api.post<{ id: string }>(`/forms/${formId}/submissions`, answer),
    "Create submission",
  );
  const grant = await api.submissions.createAccessToken({
    formId,
    submissionId: submission.id,
    expiryMinutes: 60,
    permissions: ["view", "edit"],
  });
  const access = must(grant, "Create access token");
  return { submissionId: submission.id, token: access.token };
}

async function setUp(
  api: EndatixApi,
  browser: Browser,
  items: Items,
): Promise<Fixture> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const { email, password } = e2eCredentials()!;
    await new SignInPage(page).performSignInFlow(email, password);
    await storeImages(api, page, items);
    const link = await createSubmissionLink(api, items.formId);
    return { ...items, ...link, signedIn: await context.storageState() };
  } finally {
    await context.close();
  }
}

test.use({ launchOptions: storageLaunchOptions() });

test.describe("Stored rich-text images", () => {
  // Without a named storage host the Hub drops stored image sources, so there is nothing to measure.
  test.skip(
    !storageHost() || !e2eCredentials(),
    "Set E2E_STORAGE_HOST, E2E_EMAIL and E2E_PASSWORD.",
  );
  test.describe.configure({ mode: "default" });

  let api: EndatixApi;
  let items: Items | undefined;
  let fixture: Fixture;
  let failed = false;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    api = await signInE2eApi();
    items = await createItems(api);
    try {
      fixture = await setUp(api, browser, items);
    } catch (error) {
      failed = true;
      throw error;
    }
  });

  test.afterEach(({}, testInfo) => {
    failed ||= testInfo.status !== testInfo.expectedStatus;
  });

  // The template always goes (the templates list has no kept-data record); the form stays on a failure.
  test.afterAll(async () => {
    if (!items) return;
    const deleted = await api.delete(`/form-templates/${items.templateId}`);
    await releaseE2eForms(api, [items.formId], failed);
    if (!deleted.success)
      throw new Error(`Delete template failed: ${deleted.error.message}`);
  });

  for (const surface of SURFACES) {
    test(`${surface.name} reads stored images signed, in a reserved box`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const context = await browser.newContext(
        surface.signedIn ? { storageState: fixture.signedIn } : {},
      );
      try {
        const page = await context.newPage();
        await expectSignedStableImages(page, {
          open: () => surface.open(page, fixture),
          scope: surface.scope,
          expected: surface.expected,
        });
      } finally {
        await context.close();
      }
    });
  }
});
