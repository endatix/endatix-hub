import { expect, type Page, test } from "@playwright/test";
import { EndatixApi } from "@/lib/endatix-api/endatix-api";
import { ContactFormPage } from "../../pages/contact/contact-form.page";
import contactFormDefinition from "../../fixtures/contact-form.json";
import {
  generateTestData,
  takeDebugScreenshot,
  getFpskCookie,
} from "../../utils/test-helpers";
import { publishE2eForm } from "../../utils/form-api";
import { releaseE2eForms } from "../../utils/e2e-form-release";
import { runE2eForms } from "../../utils/run-e2e-form";
import { e2eCredentials, signInE2eApi } from "../../utils/screen-out-api";

test.describe("Contact Form Submission", () => {
  let api: EndatixApi;

  test.beforeAll(async () => {
    // Local runs without Hub credentials skip; CI sets E2E_EMAIL and E2E_PASSWORD.
    test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
    api = await signInE2eApi();
  });

  test("should successfully submit a contact form with all required fields", async ({
    page,
  }) => {
    const testData = generateTestData("valid_user");

    await withContactForm(page, async (contactFormPage) => {
      await contactFormPage.fillContactForm(testData);

      await expect
        .poll(() => getFpskCookie(page), {
          message: "FPSK for partial submission should exist",
        })
        .toBeDefined();

      await contactFormPage.submitForm();

      try {
        await contactFormPage.expectFormSubmitted(testData.name);
      } catch (error) {
        await takeDebugScreenshot(page, "contact-form-submission-failed");
        throw error;
      }
    });
  });

  test("should display validation errors when submitting without required fields", async ({
    page,
  }) => {
    await withContactForm(page, async (contactFormPage) => {
      await contactFormPage.fillContactForm({
        name: undefined,
        email: undefined,
        message: undefined,
      });
      await contactFormPage.submitForm();

      try {
        await contactFormPage.expectValidationErrors();
      } catch (error) {
        await takeDebugScreenshot(page, "contact-form-validation-failed");
        throw error;
      }
    });
  });

  /** Publishes the contact form, opens its share page, runs the body, then deletes the form. */
  async function withContactForm(
    page: Page,
    body: (contactFormPage: ContactFormPage) => Promise<void>,
  ): Promise<void> {
    const formId = await publishE2eForm(api, {
      name: `e2e contact form ${Date.now()}`,
      definitionJson: JSON.stringify(contactFormDefinition),
      isPublic: true,
      limitOnePerUser: false,
    });
    await runE2eForms(
      [formId],
      (keep) => releaseE2eForms(api, [formId], keep),
      async () => {
        const contactFormPage = new ContactFormPage(page);
        await contactFormPage.navigate(formId);
        await body(contactFormPage);
      },
    );
  }
});
