import { fireEvent, render, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { DesignerRuntimeProvider, useDesignerRuntime } from "@/lib/designer-runtime";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { clientStorageConfig } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { RichTextImageDisplay } from "../rich-text-image-display";

const config = clientStorageConfig({ isPrivate: true });
const src = `https://${config.hostName}/content/t/2/img.png`;
const signed = `${src}?signature=temporary`;
const fetchRead = vi.fn();
const StoredImage = (props: { alt: string; src: string }) => createElement("img", props);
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
        <StoredImage alt="Template logo" src={src} />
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
        <StoredImage alt="Thanks" src={src} />
      </div>,
    );

    // Assert
    await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(signed));
  },
);

function s3SignedNow() {
  const amzDate = new Date().toISOString().replaceAll(/[-:]|\.\d+/g, "");
  const s3Signed = `${src}?X-Amz-Date=${amzDate}&X-Amz-Expires=60&X-Amz-Signature=abc`;
  fetchRead.mockImplementation(() =>
    Promise.resolve(Response.json({ resolved: { [src]: { url: s3Signed } } })),
  );
  return s3Signed;
}

function RenameForm() {
  const { updateState } = useDesignerRuntime();
  return <button type="button" onClick={() => updateState({ formName: "Renamed" })}>Rename</button>;
}

it("keeps a live grant across Designer state updates", async () => {
  // Arrange
  const s3Signed = s3SignedNow();
  const { getByRole } = render(
    <DesignerRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <RenameForm />
        <RichTextImageDisplay>
          <span className="sv-string-viewer"><StoredImage alt="Logo" src={src} /></span>
        </RichTextImageDisplay>
      </AssetStorageClientProvider>
    </DesignerRuntimeProvider>,
  );
  const image = getByRole("img");
  await waitFor(() => expect(image.getAttribute("src")).toBe(s3Signed));

  // Act
  fireEvent.click(getByRole("button"));
  await nextTask();

  // Assert
  expect(image.getAttribute("src")).toBe(s3Signed);
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

it("reuses a live grant when a string viewer is recreated", async () => {
  // Arrange
  const s3Signed = s3SignedNow();
  const viewer = (key: string) => (
    <span key={key} className="sv-string-viewer">
      <StoredImage alt="Logo" src={src} />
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

function renderQuillEditor() {
  return renderDisplay(
    <>
      <div id="editor" className="rich-text-editor">
        <div className="ql-editor" contentEditable suppressContentEditableWarning>
          <StoredImage alt="Stored image" src={src} />
        </div>
      </div>
      <button type="button">Elsewhere</button>
    </>,
  );
}

const previewStyle = (container: HTMLElement) =>
  container.querySelector("style[data-image-preview]")?.textContent ?? "";

it("keeps private display credentials outside editable Quill HTML", async () => {
  // Arrange
  const { container, getByRole } = renderQuillEditor();
  const editable = container.querySelector<HTMLElement>(".ql-editor")!;
  await waitFor(() => expect(previewStyle(container)).toContain("temporary"));

  // Act
  editable.focus();

  // Assert
  expect(editable.innerHTML).not.toContain("temporary");
  expect(getByRole("img").getAttribute("src")).toBe(src);
});

it("keeps the Quill preview and its canonical source after focus leaves the editor", async () => {
  // Arrange
  const { container, getByRole } = renderQuillEditor();
  const editable = container.querySelector<HTMLElement>(".ql-editor")!;
  await waitFor(() => expect(previewStyle(container)).toContain("temporary"));
  editable.focus();
  await nextTask();

  // Act
  getByRole("button").focus();
  await nextTask();

  // Assert
  expect(getByRole("img").getAttribute("src")).toBe(src);
  expect(previewStyle(container)).toContain("temporary");
  expect(fetchRead).toHaveBeenCalledTimes(1);
});
