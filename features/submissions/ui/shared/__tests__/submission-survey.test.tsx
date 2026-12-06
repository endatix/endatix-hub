import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clientStorageConfig } from "@/features/asset-storage/__tests__/test-storage-config";
import { AssetStorageClientProvider } from "@/features/asset-storage/client";
import { DesignerRuntimeProvider } from "@/lib/designer-runtime";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import type { Submission } from "@/lib/endatix-api";
import { recordRequestedImageSources } from "@/test/stubs/requested-image-sources";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { holdSignedReads, signedUrl, stubSignedReads } from "@/test/stubs/signed-reads";
import SubmissionSurvey from "../submission-survey";

vi.mock("@/features/forms/application/actions/get-custom-questions.action", () => ({
  getCustomQuestionsAction: vi.fn(),
}));

vi.mock("@/lib/themes/use-endatix-themes", () => {
  const theme = {};
  return { useEndatixSurveyTheme: () => theme };
});

const config = clientStorageConfig({ isPrivate: true });
const stored = `https://${config.hostName}/content/f/3/reef.png`;
const noCustomQuestions: string[] = [];
let fetchRead: ReturnType<typeof stubSignedReads>;
let recording: ReturnType<typeof recordRequestedImageSources>;

beforeEach(() => {
  stubResizeObserver();
  fetchRead = stubSignedReads();
  recording = recordRequestedImageSources();
});

afterEach(() => recording.stop());

const submission = {
  id: "9",
  formId: "3",
  jsonData: JSON.stringify({ site: "North reef" }),
  formDefinition: {
    jsonData: JSON.stringify({
      elements: [{
        type: "text",
        name: "site",
        title: `<img src="${stored}" alt="Reef" data-natural-size="400x330"> Which reef?`,
      }],
    }),
  },
} as unknown as Submission;

function renderSubmission(readOnly: boolean, link: "hub" | "token" = "hub") {
  const survey = <SubmissionSurvey submission={submission} customQuestions={noCustomQuestions} readOnly={readOnly} />;
  return render(
    <AssetStorageClientProvider config={config}>
      {link === "hub" ? (
        <DesignerRuntimeProvider initialState={{ formId: "3", submissionId: "9" }}>{survey}</DesignerRuntimeProvider>
      ) : (
        <FormRuntimeProvider initialState={{ formId: "3", submissionId: "9", token: "access", tokenType: "AccessToken" }}>
          {survey}
        </FormRuntimeProvider>
      )}
    </AssetStorageClientProvider>,
  );
}

it.each([
  ["Hub edit", false, "hub"],
  ["token view", true, "token"],
  ["token edit", false, "token"],
] as const)(
  "requests a stored private image in a question title only at its signed URL (%s)",
  async (_surface, readOnly, link) => {
    // Act
    const { findByAltText } = renderSubmission(readOnly, link);

    // Assert
    const image = await findByAltText("Reef");
    await waitFor(() => expect(image.getAttribute("src")).toBe(signedUrl(stored)));
    expect(recording.requested).toEqual([signedUrl(stored)]);
  },
);

it("keeps a stored image's box with a stand-in of its natural size while it is being signed", async () => {
  // Arrange
  const grant = holdSignedReads(fetchRead);

  // Act
  const { findByAltText } = renderSubmission(true);
  const image = await findByAltText("Reef");
  const standIn = decodeURIComponent(image.getAttribute("src") ?? "");
  grant();

  // Assert
  expect(standIn).toBe('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="330"/>');
  await waitFor(() => expect(image.getAttribute("src")).toBe(signedUrl(stored)));
});
