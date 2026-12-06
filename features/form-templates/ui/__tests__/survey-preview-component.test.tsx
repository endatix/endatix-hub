import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { EndatixConfigProvider } from "@/components/providers/endatix-config-provider";
import { clientStorageConfig } from "@/features/asset-storage/__tests__/test-storage-config";
import { AssetStorageClientProvider } from "@/features/asset-storage/client";
import { EMPTY_CLIENT_ENDATIX_CONFIG } from "@/features/config/client-endatix-config";
import { DesignerRuntimeProvider } from "@/lib/designer-runtime";
import { recordRequestedImageSources } from "@/test/stubs/requested-image-sources";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { holdSignedReads, signedUrl, stubSignedReads } from "@/test/stubs/signed-reads";
import type { FormTemplate } from "@/types";
import SurveyPreviewComponent from "../survey-preview-component";

const config = clientStorageConfig({ isPrivate: true });
const stored = `https://${config.hostName}/content/t/7/reef.png`;
let fetchRead: ReturnType<typeof stubSignedReads>;
let recording: ReturnType<typeof recordRequestedImageSources>;

beforeEach(() => {
  stubResizeObserver();
  fetchRead = stubSignedReads();
  recording = recordRequestedImageSources();
});

afterEach(() => recording.stop());

function renderPreview() {
  const template = {
    id: "7",
    name: "Reef survey",
    jsonData: JSON.stringify({
      elements: [{
        type: "text",
        name: "site",
        title: `<img src="${stored}" alt="Reef" data-natural-size="400x330"> Which reef?`,
      }],
    }),
  } as FormTemplate;
  return render(
    <EndatixConfigProvider value={EMPTY_CLIENT_ENDATIX_CONFIG}>
      <AssetStorageClientProvider config={config}>
        <DesignerRuntimeProvider initialState={{ templateId: "7" }}>
          <SurveyPreviewComponent template={template} />
        </DesignerRuntimeProvider>
      </AssetStorageClientProvider>
    </EndatixConfigProvider>,
  );
}

it("requests a stored private image in a question title only at its signed URL, read in the template's scope", async () => {
  // Act
  const { findByAltText } = renderPreview();

  // Assert
  const image = await findByAltText("Reef");
  await waitFor(() => expect(image.getAttribute("src")).toBe(signedUrl(stored)));
  expect(recording.requested).toEqual([signedUrl(stored)]);
  const reads = fetchRead.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)]);
  expect(reads).toContainEqual(["/api/hub/v0/storage/read-urls", { urls: [stored], templateId: "7" }]);
});

it("keeps a stored image's box with a stand-in of its natural size while it is being signed", async () => {
  // Arrange
  const grant = holdSignedReads(fetchRead);

  // Act
  const { findByAltText } = renderPreview();
  const image = await findByAltText("Reef");
  const standIn = decodeURIComponent(image.getAttribute("src") ?? "");
  grant();

  // Assert
  expect(standIn).toBe('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="330"/>');
  await waitFor(() => expect(image.getAttribute("src")).toBe(signedUrl(stored)));
});
