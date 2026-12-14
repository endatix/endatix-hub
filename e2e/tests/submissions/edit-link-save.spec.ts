import { expect, test } from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { publishE2eForm } from "../../utils/form-api";
import {
  e2eCredentials,
  releaseE2eForms,
  signInE2eApi,
} from "../../utils/screen-out-api";

// A respondent saves changes through an edit link (`/edit/{formId}?token=`) and the API stores them
// (endatix-hub#1669: the save used to call the API from the browser and never sent a request).
const definition = {
  pages: [
    {
      name: "page1",
      elements: [{ type: "text", name: "nickname", title: "Nickname" }],
    },
  ],
};

function must<T>(
  result:
    | { success: true; data: T }
    | { success: false; error: { message: string } },
  what: string,
): T {
  if (!result.success)
    throw new Error(`${what} failed: ${result.error.message}`);
  return result.data;
}

test.describe("Edit link", () => {
  // Local runs without Hub credentials skip; CI sets E2E_EMAIL and E2E_PASSWORD.
  test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
  test.describe.configure({ mode: "default" });

  let api: EndatixApi;
  let formId: string;
  let submissionId: string;
  let token: string;
  let failed = false;

  test.beforeAll(async () => {
    api = await signInE2eApi();
    formId = await publishE2eForm(api, {
      name: `Edit link save ${Date.now()}`,
      definitionJson: JSON.stringify(definition),
      isPublic: false,
      limitOnePerUser: false,
    });
    const submission = must(
      await api.post<{ id: string }>(`/forms/${formId}/submissions`, {
        jsonData: JSON.stringify({ nickname: "before" }),
        isComplete: true,
      }),
      "Create submission",
    );
    submissionId = submission.id;
    const access = must(
      await api.submissions.createAccessToken({
        formId,
        submissionId,
        expiryMinutes: 60,
        permissions: ["view", "edit"],
      }),
      "Create access token",
    );
    token = access.token;
  });

  test.afterEach(({}, testInfo) => {
    failed ||= testInfo.status !== testInfo.expectedStatus;
  });

  test.afterAll(async () => {
    if (formId) await releaseE2eForms(api, [formId], failed);
  });

  test("saves a changed answer", async ({ page }) => {
    test.info().annotations.push({ type: "formId", description: formId });
    const consoleLines: string[] = [];
    page.on("console", (line) => consoleLines.push(line.text()));
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(`/edit/${formId}?token=${token}`);

    const nickname = page.getByRole("textbox", { name: "Nickname" });
    await expect(nickname).toHaveValue("before");
    await nickname.fill("after");
    await nickname.blur();

    await page.getByRole("button", { name: "Save Changes" }).click();
    await page.getByRole("button", { name: "Yes, save changes" }).click();
    await expect(page.getByText("Changes saved")).toBeVisible();

    const stored = must(
      await api.get<{ jsonData: string }>(
        `/forms/${formId}/submissions/${submissionId}`,
      ),
      "Read submission",
    );
    expect(JSON.parse(stored.jsonData)).toEqual({ nickname: "after" });
    expect(consoleLines.filter((line) => line.includes(token))).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
