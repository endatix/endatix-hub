import { render, waitFor } from "@testing-library/react";
import type { Model } from "survey-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clientStorageConfig } from "@/features/asset-storage/__tests__/test-storage-config";
import { AssetStorageClientProvider } from "@/features/asset-storage/client";
import { DesignerRuntimeProvider } from "@/lib/designer-runtime";
import type { Submission } from "@/lib/endatix-api";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { recordRequestedImageSources } from "@/test/stubs/requested-image-sources";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { holdSignedReads, signedUrl, stubSignedReads } from "@/test/stubs/signed-reads";
import SubmissionSurvey from "../submission-survey";

vi.mock("@/features/forms/application/actions/get-custom-questions.action", () => ({
  getCustomQuestionsAction: vi.fn(),
}));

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

type Link = "hub" | "token";

/** The read request each link's runtime makes for the stored image. */
const expectedRead: Record<Link, [string, Record<string, unknown>]> = {
  hub: ["/api/hub/v0/storage/read-urls", { urls: [stored], formId: "3", submissionId: "9" }],
  token: ["/api/public/v0/storage/read-urls", { richTextImages: [stored], formId: "3", submissionId: "9", token: "access", tokenType: "AccessToken" }],
};

function renderSubmission(readOnly: boolean, link: Link = "hub", onModelCreated?: (model: Model) => void) {
  const survey = <SubmissionSurvey submission={submission} customQuestions={noCustomQuestions} readOnly={readOnly} onModelCreated={onModelCreated} />;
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

function readRequests() {
  return fetchRead.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)]);
}

it.each([
  ["Hub view", true, "hub"],
  ["Hub edit", false, "hub"],
  ["token view", true, "token"],
  ["token edit", false, "token"],
] as const)(
  "requests a stored private image in a question title only at its signed URL, read in the link's scope (%s)",
  async (_surface, readOnly, link) => {
    // Act
    const { findByAltText } = renderSubmission(readOnly, link);

    // Assert
    const image = await findByAltText("Reef");
    await waitFor(() => expect(image.getAttribute("src")).toBe(signedUrl(stored)));
    expect(recording.requested).toEqual([signedUrl(stored)]);
    const [endpoint, body] = expectedRead[link];
    expect(readRequests()).toContainEqual([endpoint, expect.objectContaining(body)]);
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

it("keeps the held-back image out of the answers and the definition an edit saves", async () => {
  // Arrange
  let model: Model | undefined;
  const grant = holdSignedReads(fetchRead);
  const { findByAltText } = renderSubmission(false, "hub", (created) => { model = created; });
  await findByAltText("Reef");

  // Act
  model!.setValue("site", "South reef");
  grant();

  // Assert
  const saved = JSON.stringify([model!.data, model!.toJSON()]);
  expect(saved).not.toMatch(/data-stored-src|data:image/);
  expect(JSON.stringify(model!.toJSON())).toContain(`src=\\"${stored}\\"`);
});
