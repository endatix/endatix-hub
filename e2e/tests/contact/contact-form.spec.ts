import { expect, test } from "@playwright/test";
import { EndatixApi } from "@/lib/endatix-api/endatix-api";
import {
  CONTACT_FORM_DEFINITION,
  ContactFormPage,
} from "../../pages/contact/contact-form.page";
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
  let formId: string;
  let contactFormPage: ContactFormPage;

  test.beforeAll(async () => {
    // Local runs without Hub credentials skip; CI sets E2E_EMAIL and E2E_PASSWORD.
    test.skip(!e2eCredentials(), "Set E2E_EMAIL and E2E_PASSWORD.");
    api = await signInE2eApi();
  });

  test.beforeEach(async ({ page }) => {
    formId = await publishE2eForm(api, {
      name: `e2e contact form ${Date.now()}`,
      definitionJson: JSON.stringify(CONTACT_FORM_DEFINITION),
      isPublic: true,
      limitOnePerUser: false,
    });
    contactFormPage = new ContactFormPage(page);
  });

  test("should successfully submit a contact form with all required fields", async ({
    page,
  }) => {
    const testData = generateTestData("valid_user");

    await runSeeded(async () => {
      await contactFormPage.navigate(formId);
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
    await runSeeded(async () => {
      await contactFormPage.navigate(formId);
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

  function runSeeded(body: () => Promise<void>): Promise<void> {
    return runE2eForms(
      [formId],
      (keep) => releaseE2eForms(api, [formId], keep),
      body,
    );
  }
});
