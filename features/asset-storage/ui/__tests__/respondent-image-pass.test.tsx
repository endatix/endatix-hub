import { render, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { Model, type QuestionCheckboxModel } from "survey-core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { useRichText } from "@/lib/survey-features/rich-text";
import { PENDING_IMAGE_CLASS } from "@/lib/survey-features/rich-text/reserved-image-box";
import { clientStorageConfig } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { RichTextImageDisplay, useRespondentImagePass } from "../rich-text-image-display";
import { recordRequestedImageSources } from "@/test/stubs/requested-image-sources";
import { holdSignedReads, signedUrl, stubSignedReads } from "@/test/stubs/signed-reads";

const config = clientStorageConfig({ isPrivate: true });
const stored = `https://${config.hostName}/content/f/1/reef.png`;
const signed = signedUrl(stored);
const external = "https://images.example.com/reef.png";
const inline = "data:image/png;base64,iVBORw0KGgo=";
let fetchRead: ReturnType<typeof stubSignedReads>;
let recording: ReturnType<typeof recordRequestedImageSources>;

beforeEach(() => {
  fetchRead = stubSignedReads();
  recording = recordRequestedImageSources();
});

afterEach(() => recording.stop());

function ChoiceLabel({ model }: Readonly<{ model: Model }>) {
  const renderImage = useRespondentImagePass();
  useRichText(model, { renderImage });
  const [html, setHtml] = useState("");
  useEffect(() => {
    setHtml((model.getQuestionByName("site") as QuestionCheckboxModel).choices[0].locText.renderedHtml);
  }, [model]);
  return <span className="sv-string-viewer" dangerouslySetInnerHTML={{ __html: html }} />;
}

function renderLabel(image: string) {
  const model = new Model({
    elements: [{ type: "checkbox", name: "site", choices: [{ value: "reef", text: `${image}<p>Reef</p>` }] }],
  });
  return render(
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <RichTextImageDisplay>
          <ChoiceLabel model={model} />
        </RichTextImageDisplay>
      </AssetStorageClientProvider>
    </FormRuntimeProvider>,
  );
}

it("requests a stored private image only at its signed URL, then gives it its alt text", async () => {
  // Act
  const { getByRole } = renderLabel(`<img src="${stored}" alt="Reef">`);

  // Assert
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(signed));
  expect([...new Set(recording.requested)]).toEqual([signed]);
  expect(getByRole("img").getAttribute("alt")).toBe("Reef");
});

it.each([["another host", external], ["inline data", inline]])("renders an image on %s as authored", async (_label, src) => {
  // Act
  const { container } = renderLabel(`<img src="${src}" alt="Reef">`);

  // Assert
  await waitFor(() => expect(container.querySelector("img")?.outerHTML).toBe(`<img src="${src}" alt="Reef">`));
  expect(new Set(recording.requested)).toEqual(new Set(src.startsWith("data:") ? [] : [src]));
  expect(fetchRead).not.toHaveBeenCalled();
});

it("leaves a stored image that may not be read without a source, showing its alt text in its own box", async () => {
  // Arrange
  fetchRead.mockImplementation(() => Promise.resolve(Response.json({ resolved: {} })));

  // Act
  const { container } = renderLabel(`<img src="${stored}" alt="Reef" data-natural-size="400x330">`);

  // Assert
  await waitFor(() => expect(container.querySelector("img")?.hasAttribute("data-stored-src")).toBe(false));
  expect(container.querySelector("img")?.hasAttribute("src")).toBe(false);
  expect(container.querySelector("img")?.getAttribute("alt")).toBe("Reef");
  expect(recording.requested).toEqual([]);
  expect(container.querySelector("img")?.classList.contains(PENDING_IMAGE_CLASS)).toBe(false);
});

it("holds a recorded image's box with a transparent stand-in of its natural size, never its unsigned source", async () => {
  // Arrange
  const grant = holdSignedReads(fetchRead);
  const { container } = renderLabel(`<img src="${stored}" alt="Reef" data-natural-size="400x330">`);
  const image = () => container.querySelector("img")!;
  await waitFor(() => expect(fetchRead).toHaveBeenCalled());
  const standIn = decodeURIComponent(image().getAttribute("src") ?? "");

  // Act
  grant();

  // Assert
  expect(standIn).toBe('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="330"/>');
  expect(image().getAttribute("alt")).toBe("Reef");
  await waitFor(() => expect(image().getAttribute("src")).toBe(signed));
  expect(image().hasAttribute("data-stored-src")).toBe(false);
  expect(recording.requested).not.toContain(stored);
});

it("holds back a stored image's candidate sources too, so none is requested unsigned", async () => {
  // Act
  const { container } = renderLabel(`<img src="${stored}" srcset="${stored} 2x" alt="Reef">`);

  // Assert
  await waitFor(() => expect(container.querySelector("img")?.getAttribute("src")).toBe(signed));
  expect(container.querySelector("img")?.hasAttribute("srcset")).toBe(false);
  expect(recording.requested).not.toContain(stored);
});

it("reserves a recorded image's box until it loads", async () => {
  // Arrange
  const { container } = renderLabel(`<img src="${stored}" alt="Reef" data-natural-size="400x330">`);
  const image = () => container.querySelector("img")!;
  await waitFor(() => expect(image().getAttribute("src")).toBe(signed));
  const reserved = image().classList.contains(PENDING_IMAGE_CLASS);

  // Act
  image().dispatchEvent(new Event("load"));

  // Assert
  expect(reserved).toBe(true);
  expect(image().classList.contains(PENDING_IMAGE_CLASS)).toBe(false);
});
