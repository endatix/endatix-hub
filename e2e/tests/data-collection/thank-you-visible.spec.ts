import { expect, type Locator, type Page, test } from "@playwright/test";
import type { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { publishE2eForm } from "../../utils/form-api";
import { openEmbedHost } from "../../utils/open-embed-host";
import { runE2eForms } from "../../utils/run-e2e-form";
import {
  e2eCredentials,
  releaseE2eForms,
  signInE2eApi,
} from "../../utils/screen-out-api";
import {
  hubBaseUrl,
  questionInput,
  SURFACES,
  surfaceOf,
  surveyRoot,
  type SurfaceKind,
  type SurveySurface,
} from "../../utils/survey-surface";

/**
 * endatix-hub#1673: after a respondent completes a public form, the thank-you message is in the
 * viewport and nothing covers it, on the share page and in a content-sized embed, at desktop and
 * mobile sizes, for the default message and a custom `completedHtml`.
 */

const QUESTION = "Your name";
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

/** How long the success toast stays up (SurveyJS notifications.lifetime) plus its fade-in. */
const TOAST_WINDOW_MS = 2_500;

const THANK_YOU_CASES = [
  {
    name: "default message",
    completedHtml: undefined,
    lines: ["Thank you for completing the survey"],
  },
  {
    name: "custom completedHtml",
    completedHtml:
      "<h3>Thanks, we got your answers!</h3><p>You can close this tab now.</p>",
    lines: ["Thanks, we got your answers!", "You can close this tab now."],
  },
] as const;

type ThankYouCase = (typeof THANK_YOU_CASES)[number];

let api: EndatixApi;

// One API sign-in for the file: parallel workers each signing in fail on a local API.
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // Local runs without Hub credentials skip; CI sets E2E_EMAIL and E2E_PASSWORD.
  test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
  api = await signInE2eApi();
});

for (const [size, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`Thank-you message at ${size} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const kind of SURFACES) {
      for (const thankYou of THANK_YOU_CASES) {
        test(`${kind}, ${thankYou.name}: visible in the viewport and not covered`, async ({
          page,
        }) => {
          await withPublicForm(thankYou, async (formId) => {
            const survey = await openPublicForm(page, kind, formId);
            await questionInput(survey, QUESTION).fill("Ada");
            await surveyRoot(survey)
              .getByRole("button", { name: "Complete" })
              .click();

            const lines = thankYou.lines.map((text) =>
              thankYouPage(survey).getByText(text, { exact: true }),
            );
            for (const line of lines) {
              await expect(line).toBeInViewport({ ratio: 1 });
            }
            if (kind === "iframe") {
              await expect(embedFrame(page, formId)).toBeInViewport();
            }
            // The success toast comes once the submit returns. It stays a live region, hidden from sight only.
            const savedToast = survey.locator(
              ".sv-save-data_root.sv-save-data_success",
            );
            await savedToast.waitFor({ state: "attached" });
            await expect(savedToast).toHaveAttribute("role", "alert");
            await expect(savedToast).toHaveText(/\S/);
            expect(await coveredLines(thankYouPage(survey))).toEqual([]);
          });
        });
      }
    }
  });
}

async function withPublicForm(
  thankYou: ThankYouCase,
  body: (formId: string) => Promise<void>,
): Promise<void> {
  const formId = await publishE2eForm(api, {
    name: `e2e thank-you ${Date.now()}`,
    definitionJson: JSON.stringify({
      pages: [
        {
          name: "page1",
          elements: [{ type: "text", name: "q1", title: QUESTION }],
        },
      ],
      ...(thankYou.completedHtml
        ? { completedHtml: thankYou.completedHtml }
        : {}),
    }),
    isPublic: true,
    limitOnePerUser: false,
  });
  await runE2eForms(
    [formId],
    (keep) => releaseE2eForms(api, [formId], keep),
    () => body(formId),
  );
}

/** The share page, or a host page whose embed is sized to its content (the default height mode). */
async function openPublicForm(
  page: Page,
  kind: SurfaceKind,
  formId: string,
): Promise<SurveySurface> {
  if (kind === "share") {
    await page.goto(new URL(`/share/${formId}`, hubBaseUrl()).toString());
  } else {
    await openEmbedHost(page, { baseURL: hubBaseUrl(), formId });
  }
  const survey = surfaceOf(page, kind, formId);
  await surveyRoot(survey).waitFor({ timeout: 30_000 });
  return survey;
}

function thankYouPage(survey: SurveySurface): Locator {
  return survey.locator(".sd-completedpage");
}

function embedFrame(page: Page, formId: string): Locator {
  return page.locator(`iframe[id^="edxf-${formId}"]`);
}

/**
 * Watches the thank-you page for the success toast's lifetime and returns each text line that a
 * shown toast overlapped or that is not the topmost element at its centre. `toBeInViewport`
 * cannot see this: it checks the viewport, not what is on top.
 */
async function coveredLines(thankYou: Locator): Promise<string[]> {
  return thankYou.evaluate(
    (completed, windowMs) =>
      new Promise<string[]>((resolve) => {
        const covered = new Set<string>();
        const overlaps = (a: DOMRect, b: DOMRect) =>
          a.left < b.right &&
          b.left < a.right &&
          a.top < b.bottom &&
          b.top < a.bottom;
        const shownToasts = () =>
          [...document.querySelectorAll<HTMLElement>(".sv-save-data_root")]
            .filter((toast) => {
              const style = getComputedStyle(toast);
              const box = toast.getBoundingClientRect();
              return (
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                style.clipPath === "none" &&
                Number(style.opacity) > 0 &&
                box.width > 1 &&
                box.height > 1
              );
            })
            .map((toast) => toast.getBoundingClientRect());
        const onTopAtCentre = (line: Element, box: DOMRect) => {
          const hit = document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          );
          return hit !== null && (hit === line || line.contains(hit));
        };
        const lines = () => {
          const blocks = [
            ...completed.querySelectorAll<HTMLElement>(":scope > *"),
          ];
          return blocks.length > 0 ? blocks : [completed];
        };
        const end = performance.now() + windowMs;
        const sample = () => {
          const toasts = shownToasts();
          for (const line of lines()) {
            const box = line.getBoundingClientRect();
            if (
              toasts.some((toast) => overlaps(toast, box)) ||
              !onTopAtCentre(line, box)
            ) {
              covered.add((line.textContent ?? "").trim());
            }
          }
          if (performance.now() < end) {
            requestAnimationFrame(sample);
          } else {
            resolve([...covered]);
          }
        };
        sample();
      }),
    TOAST_WINDOW_MS,
  );
}
