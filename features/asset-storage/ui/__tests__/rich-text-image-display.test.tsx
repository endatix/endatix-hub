import { fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { clientStorageConfig } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { RichTextImageDisplay } from "../rich-text-image-display";

const config = clientStorageConfig({ isPrivate: true });
const src = `https://${config.hostName}/content/t/2/img.png`;
const signed = `${src}?signature=temporary`;
const fetchRead = vi.fn();
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeEach(() => {
  fetchRead.mockImplementation(() =>
    Promise.resolve(Response.json({ resolved: { [src]: { url: signed } } })),
  );
  vi.stubGlobal("fetch", fetchRead);
});

function renderDisplay(children: ReactNode) {
  return render(
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <RichTextImageDisplay>{children}</RichTextImageDisplay>
      </AssetStorageClientProvider>
    </FormRuntimeProvider>,
  );
}

function renderInlineEditor() {
  return renderDisplay(
    <>
      <span className="sv-string-editor--html" role="textbox" tabIndex={0} contentEditable suppressContentEditableWarning>
        <img alt="Template logo" src={src} />
      </span>
      <button type="button">Elsewhere</button>
    </>,
  );
}

it("restores an inline editor's original source before focus reaches the editor", async () => {
  // Arrange
  const { getByRole } = renderInlineEditor();

  // Act
  const image = getByRole("img");
  await waitFor(() => expect(image.getAttribute("src")).toBe(signed));
  getByRole("textbox").focus();

  // Assert
  expect(image.getAttribute("src")).toBe(src);
  expect(JSON.parse(fetchRead.mock.calls[0][1].body)).toEqual({ formId: "1", richTextImages: [src] });
});

it("shows the private image again once focus leaves the inline editor", async () => {
  // Arrange
  const { getByRole } = renderInlineEditor();
  const image = getByRole("img");
  await waitFor(() => expect(image.getAttribute("src")).toBe(signed));
  getByRole("textbox").focus();
  await nextTask();

  // Act
  getByRole("button").focus();

  // Assert
  await waitFor(() => expect(image.getAttribute("src")).toBe(signed));
});

it("leaves canonical markup for the editor's own blur handler to save", async () => {
  // Arrange
  const { getByRole } = renderInlineEditor();
  const editor = getByRole("textbox");
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(signed));
  const saved: string[] = [];
  editor.addEventListener("blur", () => saved.push(editor.innerHTML));
  editor.focus();
  await nextTask();

  // Act
  getByRole("button").focus();

  // Assert
  expect(saved).toEqual([`<img alt="Template logo" src="${src}">`]);
});

it("keeps the canonical source while the inline editor still has focus", async () => {
  // Arrange
  const { getByRole } = renderInlineEditor();
  const image = getByRole("img");
  await waitFor(() => expect(image.getAttribute("src")).toBe(signed));
  getByRole("textbox").focus();

  // Act
  fireEvent.focusOut(getByRole("textbox"));
  await nextTask();

  // Assert
  expect(image.getAttribute("src")).toBe(src);
});

it.each(["sd-completedpage", "sd-completed-before-page", "sd-body--loading"])(
  "shows a private image on the survey's raw HTML page (%s)",
  async (pageClass) => {
    // Arrange & Act
    const { getByRole } = renderDisplay(
      <div className={`sd-body ${pageClass}`}>
        <img alt="Thanks" src={src} />
      </div>,
    );

    // Assert
    await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(signed));
  },
);

it("reuses a live grant when a string viewer is recreated", async () => {
  // Arrange
  const s3Signed = `${src}?X-Amz-Date=20261202T100000Z&X-Amz-Expires=60&X-Amz-Signature=abc`;
  fetchRead.mockImplementation(() =>
    Promise.resolve(Response.json({ resolved: { [src]: { url: s3Signed } } })),
  );
  const viewer = (key: string) => (
    <span key={key} className="sv-string-viewer">
      <img alt="Logo" src={src} />
    </span>
  );
  const { getByRole, rerender } = renderDisplay(viewer("first"));
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(s3Signed));

  // Act
  rerender(
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <RichTextImageDisplay>{viewer("second")}</RichTextImageDisplay>
      </AssetStorageClientProvider>
    </FormRuntimeProvider>,
  );

  // Assert
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(s3Signed));
  expect(fetchRead).toHaveBeenCalledTimes(1);
});
