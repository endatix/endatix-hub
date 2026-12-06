import { EndatixEmbedMessage } from "@/features/embed-form/types";
import { expect, type Page, test } from "@playwright/test";
import { EndatixApi } from "@/lib/endatix-api/endatix-api";
import {
  EMBED_FILL_CONTAINER_HEIGHT_PX,
  openEmbedHost,
} from "../../utils/open-embed-host";
import { publishE2eForm } from "../../utils/form-api";
import { releaseE2eForms } from "../../utils/e2e-form-release";
import { runE2eForms } from "../../utils/run-e2e-form";
import { e2eCredentials, signInE2eApi } from "../../utils/screen-out-api";

declare global {
  interface Window {
    __receivedEmbedMessages__: EndatixEmbedMessage[];
  }
}

/**
 * Two short pages with nothing required: Next sends the scroll message, the first page is shorter
 * than the fill container, and completing navigates to an external URL the host must follow.
 */
const EMBED_FORM_DEFINITION = {
  navigateToUrl: "https://endatix.com",
  pages: [
    {
      name: "first",
      elements: [{ type: "text", name: "firstName", title: "First name" }],
    },
    {
      name: "second",
      elements: [{ type: "comment", name: "feedback", title: "Feedback" }],
    },
  ],
};

type EmbedHostOptions = Omit<Parameters<typeof openEmbedHost>[1], "formId">;

let api: EndatixApi;

test.beforeAll(async () => {
  // Local runs without Hub credentials skip; CI sets E2E_EMAIL and E2E_PASSWORD.
  test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
  api = await signInE2eApi();
});

/** Publishes the embed form, opens it in a host page, runs the body, then deletes the form. */
async function withEmbedForm(
  page: Page,
  host: EmbedHostOptions,
  body: (formId: string) => Promise<void>,
): Promise<void> {
  const formId = await publishE2eForm(api, {
    name: `e2e embed form ${Date.now()}`,
    definitionJson: JSON.stringify(EMBED_FORM_DEFINITION),
    isPublic: true,
    limitOnePerUser: false,
  });
  await runE2eForms(
    [formId],
    (keep) => releaseE2eForms(api, [formId], keep),
    async () => {
      await openEmbedHost(page, { ...host, formId });
      await body(formId);
    },
  );
}

test.describe("Embed Form Behavior (Real Environment)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      globalThis.window.__receivedEmbedMessages__ = [];
      globalThis.window.addEventListener("message", (event) => {
        if (event.data?.type?.startsWith("endatix:")) {
          globalThis.window.__receivedEmbedMessages__.push(event.data);
        }
      });
    });
  });

  test("should load the form and send the form-loaded message", async ({
    page,
    baseURL,
  }) => {
    await withEmbedForm(page, { baseURL }, async (formId) => {
      const frame = page.frameLocator(`iframe[id^="edxf-${formId}"]`);

      await expect(frame.locator(".sd-root-modern")).toBeVisible();

      const messages = await page.evaluate(
        () => globalThis.window.__receivedEmbedMessages__,
      );
      expect(messages).toContainEqual(
        expect.objectContaining({
          type: "endatix:form-loaded",
          formId,
        }),
      );
    });
  });

  test("should trigger scroll message when navigating pages", async ({
    page,
    baseURL,
  }) => {
    await withEmbedForm(page, { baseURL }, async (formId) => {
      const frame = page.frameLocator(`iframe[id^="edxf-${formId}"]`);
      await expect(frame.locator(".sd-root-modern")).toBeVisible();

      await page.evaluate(() => globalThis.window.scrollTo(0, 500));

      const nextButton = frame
        .locator(".sd-navigation__next-btn, input[value='Next']")
        .first();
      await nextButton.click();

      await expect
        .poll(async () => {
          const messages = await page.evaluate(
            () => globalThis.window.__receivedEmbedMessages__,
          );
          return messages.some(
            (m: EndatixEmbedMessage) => m.type === "endatix:scroll",
          );
        })
        .toBeTruthy();
    });
  });

  test("should delegate navigation to the parent window on completion", async ({
    page,
    baseURL,
  }) => {
    await withEmbedForm(page, { baseURL }, async (formId) => {
      const frame = page.frameLocator(`iframe[id^="edxf-${formId}"]`);
      await expect(frame.locator(".sd-root-modern")).toBeVisible();

      const nextButton = frame
        .locator(".sd-navigation__next-btn, input[value='Next']")
        .first();
      const completeButton = frame
        .locator(".sd-navigation__complete-btn, input[value='Complete']")
        .first();
      // Page through until the last page shows Complete.
      await expect(async () => {
        if (await nextButton.isVisible()) {
          await nextButton.click();
        }
        await expect(completeButton).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await completeButton.click();

      await page.waitForURL(/endatix\.com/);

      expect(page.url()).toContain("endatix.com");
    });
  });
});

test.describe("Embed Form Height Modes (Real Environment)", () => {
  const CONTAINER_HEIGHT_PX = EMBED_FILL_CONTAINER_HEIGHT_PX;

  test("fills a fixed-height parent container when content is shorter", async ({
    page,
    baseURL,
  }) => {
    await withEmbedForm(
      page,
      { baseURL, heightMode: "fill", containerHeightPx: CONTAINER_HEIGHT_PX },
      async (formId) => {
        const iframeLocator = page.locator(`iframe[id^="edxf-${formId}"]`);
        const frame = page.frameLocator(`iframe[id^="edxf-${formId}"]`);
        await expect(frame.locator(".sd-root-modern")).toBeVisible();

        const contentHeight = await frame
          .locator(".sd-root-modern")
          .evaluate((el) => el.getBoundingClientRect().height);
        expect(contentHeight).toBeLessThan(CONTAINER_HEIGHT_PX);

        await expect
          .poll(async () => {
            const box = await iframeLocator.boundingBox();
            return box?.height ?? 0;
          })
          .toBeGreaterThanOrEqual(CONTAINER_HEIGHT_PX - 5);

        const finalHeight = (await iframeLocator.boundingBox())?.height ?? 0;
        expect(finalHeight).toBeLessThan(CONTAINER_HEIGHT_PX + 20);

        const frameElement = await iframeLocator.elementHandle();
        const frameDocument = await frameElement?.contentFrame();
        const readColors = () =>
          frameDocument!.evaluate(() => {
            const card = document.querySelector(".sd-root-modern");
            return {
              body: getComputedStyle(document.body).backgroundColor,
              cardSurface: card
                ? getComputedStyle(card, "::before").backgroundColor
                : null,
            };
          });

        await expect
          .poll(async () => {
            const colors = await readColors();
            const cardSurfacePainted =
              Boolean(colors.cardSurface) &&
              colors.cardSurface !== "rgba(0, 0, 0, 0)";
            return cardSurfacePainted && colors.cardSurface === colors.body;
          })
          .toBe(true);

        const colors = await readColors();
        expect(colors.body).toBeTruthy();
        expect(colors.cardSurface).toBeTruthy();
        expect(colors.body).toBe(colors.cardSurface);
      },
    );
  });

  test("grows past the container when content is taller, and shrinks back down when content shrinks again", async ({
    page,
    baseURL,
  }) => {
    await withEmbedForm(
      page,
      { baseURL, heightMode: "fill", containerHeightPx: CONTAINER_HEIGHT_PX },
      async (formId) => {
        const iframeLocator = page.locator(`iframe[id^="edxf-${formId}"]`);
        const frame = page.frameLocator(`iframe[id^="edxf-${formId}"]`);
        await expect(frame.locator(".sd-root-modern")).toBeVisible();

        const frameElement = await iframeLocator.elementHandle();
        const frameDocument = await frameElement?.contentFrame();

        await frameDocument?.evaluate(() => {
          const spacer = document.createElement("div");
          spacer.id = "__e2e_grow_spacer__";
          spacer.style.height = "1600px";
          document.body.appendChild(spacer);
        });

        await expect
          .poll(async () => (await iframeLocator.boundingBox())?.height ?? 0)
          .toBeGreaterThan(CONTAINER_HEIGHT_PX + 100);

        await frameDocument?.evaluate(() => {
          document.getElementById("__e2e_grow_spacer__")?.remove();
        });

        await expect
          .poll(async () => (await iframeLocator.boundingBox())?.height ?? 0)
          .toBeLessThan(CONTAINER_HEIGHT_PX + 20);
      },
    );
  });
});
