import { expect, type Page, type Request, test } from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { isNotFoundError, type Submission } from "@/lib/endatix-api";
import { mintTestLinks } from "@/lib/endatix-api/audience/test-links";
import { publishE2eForm } from "../../utils/form-api";
import { createOnBehalfShare } from "../../utils/on-behalf-share";
import { runE2eForms } from "../../utils/run-e2e-form";
import {
  e2eCredentials,
  releaseE2eForms,
  signInE2eApi,
} from "../../utils/screen-out-api";
import {
  hubBaseUrl,
  questionInput,
  shareAccessUrl,
  surveyRoot,
  surfaceOf,
  type SurveySurface,
} from "../../utils/survey-surface";
import { openEmbedHost } from "../../utils/open-embed-host";

/**
 * endatix-hub#1672: on a form that needs reCAPTCHA, nothing claims success unless the API saved the
 * response. A token that never comes, or an API refusal, shows the save failure with a working retry.
 *
 * Google is stubbed in the browser (`window.grecaptcha`), so these need no reachable Google. They need
 * the stack to have reCAPTCHA on: the Hub's `ENDATIX_RECAPTCHA_SITE_KEY`, and on the API
 * `Endatix__ReCaptcha__IsEnabled`, a `SecretKey` and the e2e tenant in `EnabledForTenantIds`. Without
 * that, every case skips. A stub token never passes the API's check, so a stubbed save is proven only
 * up to the request; `E2E_RECAPTCHA_LIVE=1` (real keys, `MinimumScore=0.1`) runs a real save.
 */

const QUESTION = "Your name";
const DEFINITION = JSON.stringify({
  pages: [
    {
      name: "page1",
      elements: [{ type: "text", name: "q1", title: QUESTION }],
    },
  ],
});
const STUB_TOKEN = "e2e-stub-recaptcha-token";
const THANK_YOU = "Thank you for completing the survey";
/** SurveyJS's own `savingDataError`, which the failure title reuses. */
const FAILURE_TITLE = "An error occurred and we could not save the results.";
const SECURITY_CHECK_FAILURE = /couldn't run the security check/;
const LIVE = process.env.E2E_RECAPTCHA_LIVE === "1";
/** What the stubbed `execute` does: issue the stub token, or throw like a bad key the first time only. */
type StubMode = "token" | "throws-once";
/** The token the Hub sent with a completion, or `null` when it sent none. */
type CompletionPost = { token: string | null };

test.describe("Public form submit with reCAPTCHA", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);
  let api: EndatixApi;

  test.beforeAll(async () => {
    // Every case seeds a form and reads submissions through the API: without credentials there is nothing to call.
    test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
    api = await signInE2eApi();
    // A stack without reCAPTCHA on has nothing to prove here; the nightly stack keeps it off for every other spec.
    test.skip(
      !(await tenantRequiresReCaptcha(api)),
      "The API does not require reCAPTCHA for the e2e tenant (Endatix__ReCaptcha__*).",
    );
  });

  test.describe("public form", () => {
    test("a stubbed token goes with the completion (intercepted: proves the request, not a save)", async ({
      page,
    }) => {
      await withForm(api, "stub success", async (formId) => {
        await stubReCaptcha(page, "token");
        const posts = recordCompletionPosts(page, formId);
        await page.route(completionRoute(formId), (route) =>
          !isCompletion(route.request(), formId)
            ? route.continue()
            : route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                  submissionId: "e2e-intercepted",
                  isComplete: true,
                  status: "completed",
                }),
              }),
        );

        await openAndAnswer(page, shareUrl(formId));
        await clickComplete(page);

        await expect(page.getByText(THANK_YOU, { exact: true })).toBeVisible({
          timeout: 15_000,
        });
        expect(posts).toEqual([{ token: STUB_TOKEN }]);
      });
    });

    test("a blocked reCAPTCHA script shows the save failure, keeps the retry, and saves nothing", async ({
      page,
    }) => {
      await withForm(api, "blocked script", async (formId) => {
        let scriptRequests = 0;
        await page.route("**/recaptcha/api.js*", (route) => {
          scriptRequests += 1;
          return route.abort();
        });
        const posts = recordCompletionPosts(page, formId);

        await openAndAnswer(page, shareUrl(formId));
        await clickComplete(page);
        await expectSaveFailure(page, SECURITY_CHECK_FAILURE);
        const beforeRetry = scriptRequests;

        // The retry asks for the script again (a dead button would not), fails the same way, and still posts nothing.
        await page.getByRole("button", { name: "Try again" }).click();
        await expect.poll(() => scriptRequests).toBeGreaterThan(beforeRetry);
        await expectSaveFailure(page, SECURITY_CHECK_FAILURE);

        expect(posts).toEqual([]);
        expect(await completeSubmissions(api, formId)).toHaveLength(0);
      });
    });

    test("the API's reCAPTCHA refusal shows the save failure and saves nothing", async ({
      page,
    }) => {
      await withForm(api, "api refusal", async (formId) => {
        await stubReCaptcha(page, "token");

        await openAndAnswer(page, shareUrl(formId));
        const refusal = page.waitForResponse(
          (response) =>
            isCompletion(response.request(), formId) && !response.ok(),
        );
        await clickComplete(page);
        const body = (await (await refusal).json()) as { errorCode?: string };

        expect(body.errorCode).toBe("recaptcha_verification_failed");
        await expectSaveFailure(page);
        expect(await completeSubmissions(api, formId)).toHaveLength(0);
      });
    });

    test("a retry after a token failure asks reCAPTCHA for a new token", async ({
      page,
    }) => {
      await withForm(api, "retry", async (formId) => {
        await stubReCaptcha(page, "throws-once");
        const posts = recordCompletionPosts(page, formId);
        const uncaught = recordUncaughtErrors(page);

        await openAndAnswer(page, shareUrl(formId));
        await clickComplete(page);
        await expectSaveFailure(page, SECURITY_CHECK_FAILURE);
        expect(posts).toEqual([]);
        // The throw is handled, not left to the window (Next's dev overlay counts it as an issue).
        expect(uncaught).toEqual([]);

        // The second token is a stub, so the real API refuses it: the retry is proven by the new
        // token going out. A retry that saves is the unit test's and the live case's.
        await page.getByRole("button", { name: "Try again" }).click();
        await expect.poll(() => posts.length).toBe(1);
        expect(posts).toEqual([{ token: STUB_TOKEN }]);
        expect(await executeCalls(page)).toBe(2);
        await expectSaveFailure(page);
      });
    });

    test("embedded: a token failure posts form-error, not form-complete, and shows no thank-you", async ({
      page,
    }) => {
      await withForm(api, "embed token failure", async (formId) => {
        await stubReCaptcha(page, "throws-once");
        await recordEmbedMessages(page);

        await openEmbedHost(page, { formId, baseURL: hubBaseUrl() });
        const survey = surfaceOf(page, "iframe", formId);
        await surveyRoot(survey).waitFor({ timeout: 30_000 });
        await questionInput(survey, QUESTION).fill("Ada");
        await surveyRoot(survey)
          .getByRole("button", { name: "Complete" })
          .click();

        await expectSaveFailure(survey, SECURITY_CHECK_FAILURE);
        await expect
          .poll(() => embedMessages(page))
          .toContain("endatix:form-error");
        expect(await embedMessages(page)).not.toContain(
          "endatix:form-complete",
        );
        expect(await completeSubmissions(api, formId)).toHaveLength(0);
      });
    });

    test("live keys: the completion saves", async ({ page }) => {
      // A real save needs Google to score a real token: only a stack with live keys can run it.
      test.skip(!LIVE, "Set E2E_RECAPTCHA_LIVE=1 with live keys on the stack.");
      await withForm(api, "live", async (formId) => {
        await openAndAnswer(page, shareUrl(formId));
        await clickComplete(page);

        await expect(page.getByText(THANK_YOU, { exact: true })).toBeVisible({
          timeout: 30_000,
        });
        expect(await completeSubmissions(api, formId)).toHaveLength(1);
      });
    });
  });

  // Since endatix/endatix#2112 the API asks for and checks a token on share and test links too.
  // A completion must still never claim a save the API did not make.
  for (const entry of ["share link", "test link"] as const) {
    test.describe(entry, () => {
      test("the completion never claims a save the API did not make", async ({
        page,
      }) => {
        await withForm(api, entry, async (formId) => {
          const token = await accessToken(api, formId, entry);
          await stubReCaptcha(page, "token");

          await openAndAnswer(page, shareAccessUrl(formId, token));
          await clickComplete(page);

          const outcome = await settledOutcome(page);
          const saved = await completeSubmissions(api, formId);
          if (outcome === "thank-you") {
            expect(saved).toHaveLength(1);
          } else {
            await expectSaveFailure(page);
            expect(saved).toHaveLength(0);
          }
        });
      });

      test("the completion carries a reCAPTCHA token", async ({ page }) => {
        await withForm(api, `${entry} token`, async (formId) => {
          const token = await accessToken(api, formId, entry);
          await stubReCaptcha(page, "token");
          const posts = recordCompletionPosts(page, formId);

          await openAndAnswer(page, shareAccessUrl(formId, token));
          await clickComplete(page);

          await expect.poll(() => posts.length).toBe(1);
          expect(posts).toEqual([{ token: STUB_TOKEN }]);
          await expectSaveFailure(page);
          expect(await completeSubmissions(api, formId)).toHaveLength(0);
        });
      });
    });
  }
});

async function withForm(
  api: EndatixApi,
  label: string,
  body: (formId: string) => Promise<void>,
): Promise<void> {
  const formId = await publishE2eForm(api, {
    name: `e2e recaptcha ${label} ${Date.now()}`,
    definitionJson: DEFINITION,
    isPublic: true,
    limitOnePerUser: false,
  });
  await runE2eForms(
    [formId],
    (keep) => releaseE2eForms(api, [formId], keep),
    () => body(formId),
  );
}

/** Whether the API asks for reCAPTCHA on the e2e tenant's public forms; the Hub's site key is the stack's to set. */
async function tenantRequiresReCaptcha(api: EndatixApi): Promise<boolean> {
  const formId = await publishE2eForm(api, {
    name: `e2e recaptcha probe ${Date.now()}`,
    definitionJson: DEFINITION,
    isPublic: true,
    limitOnePerUser: false,
  });
  try {
    const active = await api.get<{ requiresReCaptcha?: boolean }>(
      `/forms/${formId}/definition`,
    );
    if (!active.success) {
      throw new Error(`Read active definition failed: ${active.error.message}`);
    }
    return active.data.requiresReCaptcha === true;
  } finally {
    await releaseE2eForms(api, [formId], false);
  }
}

/** Replaces Google's script with a stub whose `execute` behaves as `mode` says, in every frame. */
async function stubReCaptcha(page: Page, mode: StubMode): Promise<void> {
  await page.route("**/recaptcha/api.js*", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: "" }),
  );
  await page.addInitScript(
    ({ mode, token }) => {
      let calls = 0;
      const stub = {
        ready: (callback: () => void) => setTimeout(callback, 0),
        execute: () => {
          calls += 1;
          if (mode === "throws-once" && calls === 1) {
            throw new Error("Invalid site key or not loaded in api.js");
          }
          return Promise.resolve(token);
        },
      };
      Object.assign(window, {
        grecaptcha: stub,
        e2eReCaptchaCalls: () => calls,
      });
    },
    { mode, token: STUB_TOKEN },
  );
}

/** Keeps the type of every Endatix message the embed host page receives from the iframe. */
async function recordEmbedMessages(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    window.addEventListener("message", (event: MessageEvent) => {
      const type = (event.data as { type?: unknown } | null)?.type;
      if (typeof type === "string" && type.startsWith("endatix:")) {
        seen.push(type);
      }
    });
    Object.assign(window, { e2eEmbedMessages: () => seen });
  });
}

async function embedMessages(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (
      window as unknown as { e2eEmbedMessages: () => string[] }
    ).e2eEmbedMessages(),
  );
}

async function executeCalls(page: Page): Promise<number> {
  return page.evaluate(() =>
    (
      window as unknown as { e2eReCaptchaCalls: () => number }
    ).e2eReCaptchaCalls(),
  );
}

function completionRoute(formId: string): string {
  return `**/api/public/v0/forms/${formId}/submissions`;
}

type SubmitBody = {
  submissionData?: { isComplete?: boolean; reCaptchaToken?: string };
};

/** A POST of the finished form; answer saves on the way go to the same route with `isComplete` false. */
function isCompletion(request: Request, formId: string): boolean {
  return (
    request.method() === "POST" &&
    new URL(request.url()).pathname.endsWith(
      `/api/public/v0/forms/${formId}/submissions`,
    ) &&
    (request.postDataJSON() as SubmitBody).submissionData?.isComplete === true
  );
}

/** Every completion the browser posts to the Hub, with the token it carried. */
/** Errors that reach the window uncaught: each is an issue on Next's dev overlay. */
function recordUncaughtErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

function recordCompletionPosts(page: Page, formId: string): CompletionPost[] {
  const posts: CompletionPost[] = [];
  page.on("request", (request) => {
    if (!isCompletion(request, formId)) {
      return;
    }
    const body = request.postDataJSON() as SubmitBody;
    posts.push({ token: body.submissionData?.reCaptchaToken ?? null });
  });
  return posts;
}

function shareUrl(formId: string): string {
  return new URL(`/share/${formId}`, hubBaseUrl()).toString();
}

async function openAndAnswer(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await surveyRoot(page).waitFor({ timeout: 30_000 });
  await questionInput(page, QUESTION).fill("Ada");
}

async function clickComplete(page: Page): Promise<void> {
  await surveyRoot(page).getByRole("button", { name: "Complete" }).click();
}

async function expectSaveFailure(
  page: SurveySurface,
  message?: RegExp,
): Promise<void> {
  await expect(page.getByRole("heading", { name: FAILURE_TITLE })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(THANK_YOU, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  if (message) {
    await expect(page.getByText(message)).toBeVisible();
  }
}

async function settledOutcome(page: Page): Promise<"thank-you" | "failure"> {
  const thankYou = page.getByText(THANK_YOU, { exact: true });
  const failure = page.getByRole("heading", { name: FAILURE_TITLE });
  await expect(thankYou.or(failure)).toBeVisible({ timeout: 30_000 });
  return (await thankYou.isVisible()) ? "thank-you" : "failure";
}

/** A share link's `submit` token, or a test link's token for a new Test participant. */
async function accessToken(
  api: EndatixApi,
  formId: string,
  entry: "share link" | "test link",
): Promise<string> {
  if (entry === "share link") {
    const share = await createOnBehalfShare(
      api,
      formId,
      `e2e-recaptcha-${formId}`,
    );
    return share.shareToken;
  }

  const person = await api.audience.createPerson(formId, {
    identifier: `e2e-recaptcha-${formId}@example.com`,
    isTest: true,
  });
  // Test participants live in the Personalization module; with it off, the route does not exist.
  test.skip(
    isNotFoundError(person),
    "Test links need the API's PersonalizationModule (launch with --feature personalization).",
  );
  expect(person.success).toBe(true);
  const minted = await mintTestLinks(api, formId, {
    membershipIds: null,
    runsEach: 1,
    expiryMinutes: 60,
  });
  if (!minted.success || minted.data.length !== 1) {
    throw new Error("Mint test link failed.");
  }
  return minted.data[0].token;
}

async function completeSubmissions(
  api: EndatixApi,
  formId: string,
): Promise<Submission[]> {
  const listed = await api.submissions.list(formId, { pageSize: 50 });
  if (!listed.success) {
    throw new Error(`List submissions failed: ${listed.error.message}`);
  }
  return listed.data.items.filter((submission) => submission.isComplete);
}
