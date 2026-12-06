import { fireEvent, render, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { RichText, RichTextImagePolicy } from "@/components/common/rich-text";
import { DesignerRuntimeProvider, useDesignerRuntime } from "@/lib/designer-runtime";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { clientStorageConfig } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { RichTextImageDisplay } from "../rich-text-image-display";
import { usePrivateStorageDisplayUrl } from "../use-resolved-private-storage-url";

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

it("shows a private image in an image settings thumbnail outside rich text", async () => {
  // Arrange & Act
  const { getByRole } = renderDisplay(
    <div role="dialog">{createElement("img", { alt: "Harbor", src, "data-image-thumbnail": "" })}</div>,
  );

  // Assert
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(signed));
});

function renderHubRichText(html: string, storage = config) {
  return render(
    <DesignerRuntimeProvider initialState={{ formId: "1", submissionId: "2" }}>
      <AssetStorageClientProvider config={storage}>
        <RichTextImagePolicy allowedHosts={[config.hostName]}>
          <RichTextImageDisplay>
            <RichText html={html} />
          </RichTextImageDisplay>
        </RichTextImagePolicy>
      </AssetStorageClientProvider>
    </DesignerRuntimeProvider>,
  );
}

it("shows a private image in Hub rich text through a signed Hub read (Submission Details)", async () => {
  // Act
  const { getByRole } = renderHubRichText(`<img alt="Stored logo" src="${src}"> <b>Stored</b>`);

  // Assert
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(signed));
  const [url, init] = fetchRead.mock.calls[0];
  expect(String(url)).toContain("/api/hub/v0/storage/read-urls");
  expect(JSON.parse(init.body)).toEqual({ urls: [src], formId: "1", submissionId: "2" });
});

it("holds a stored image in Hub rich text back in its own box until one signed read shows it (Submission Details)", async () => {
  // Arrange
  let grant = () => {};
  fetchRead.mockImplementation(
    () => new Promise((resolve) => (grant = () => resolve(Response.json({ resolved: { [src]: { url: signed } } })))),
  );

  // Act
  const { getByRole } = renderHubRichText(`<img alt="Stored logo" src="${src}" data-natural-size="320x80"> <b>Stored</b>`);
  const image = getByRole("img", { hidden: true });
  const heldBack = { src: image.getAttribute("src"), stored: image.getAttribute("data-stored-src") };
  await waitFor(() => expect(fetchRead).toHaveBeenCalled());
  grant();

  // Assert
  expect(heldBack).toEqual({
    src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="80"/>')}`,
    stored: src,
  });
  await waitFor(() => expect(image.getAttribute("src")).toBe(signed));
  expect(image.hasAttribute("data-stored-src")).toBe(false);
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

it("holds a stored image without a recorded size back with no source and no alt text until it is signed", async () => {
  // Arrange
  fetchRead.mockImplementation(() => new Promise(() => {}));

  // Act
  const { container } = renderHubRichText(`<img alt="Stored logo" src="${src}">`);

  // Assert
  const image = container.querySelector("img");
  expect(image?.hasAttribute("src")).toBe(false);
  expect(image?.getAttribute("alt")).toBe("");
  expect(image?.getAttribute("data-stored-src")).toBe(src);
  await waitFor(() => expect(fetchRead).toHaveBeenCalled());
});

it.each([
  { name: "shows a stored image without a recorded size signed, with its alt text back", size: "", response: { resolved: { [src]: { url: signed } } }, shown: signed },
  { name: "leaves a denied stored image without a source, showing its alt text", size: ' data-natural-size="320x80"', response: { resolved: {} }, shown: null },
])("$name in Hub rich text", async ({ size, response, shown }) => {
  // Arrange
  fetchRead.mockImplementation(() => Promise.resolve(Response.json(response)));

  // Act
  const { container } = renderHubRichText(`<img alt="Stored logo" src="${src}"${size}>`);

  // Assert
  const image = container.querySelector("img") as HTMLImageElement;
  await waitFor(() => expect(image.hasAttribute("data-stored-src")).toBe(false));
  expect(image.getAttribute("src")).toBe(shown);
  expect(image.getAttribute("alt")).toBe("Stored logo");
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

it("loads an image from public storage in Hub rich text as authored, with no read", () => {
  // Act
  const { getByRole } = renderHubRichText(
    `<img alt="Stored logo" src="${src}" data-natural-size="320x80">`,
    clientStorageConfig({ isPrivate: false }),
  );

  // Assert
  expect(getByRole("img").getAttribute("src")).toBe(src);
  expect(fetchRead).not.toHaveBeenCalled();
});

function grantFor(lifetimeMs: number) {
  const granted = `${src}?grant=live`;
  const expiresOn = new Date(Date.now() + lifetimeMs).toISOString();
  fetchRead.mockImplementation(() =>
    Promise.resolve(Response.json({ resolved: { [src]: { url: granted, expiresOn, expiresInSeconds: lifetimeMs / 1_000 } } })),
  );
  return granted;
}

function RenameForm() {
  const { updateState } = useDesignerRuntime();
  return <button type="button" onClick={() => updateState({ formName: "Renamed" })}>Rename</button>;
}

it("keeps a live grant across Designer state updates", async () => {
  // Arrange
  const granted = grantFor(60_000);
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
  await waitFor(() => expect(image.getAttribute("src")).toBe(granted));

  // Act
  fireEvent.click(getByRole("button"));
  await nextTask();

  // Assert
  expect(image.getAttribute("src")).toBe(granted);
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

const viewer = (key: string) => (
  <span key={key} className="sv-string-viewer">
    <StoredImage alt="Logo" src={src} />
  </span>
);

async function renderViewerShowing(granted: string) {
  const view = renderDisplay(viewer("first"));
  await waitFor(() => expect(view.getByRole("img").getAttribute("src")).toBe(granted));
  return view;
}

function recreateViewer(rerender: (ui: ReactNode) => void) {
  rerender(
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <RichTextImageDisplay>{viewer("second")}</RichTextImageDisplay>
      </AssetStorageClientProvider>
    </FormRuntimeProvider>,
  );
}

it("reuses a live grant when a string viewer is recreated", async () => {
  // Arrange
  const granted = grantFor(60_000);
  const { getByRole, rerender } = await renderViewerShowing(granted);

  // Act
  recreateViewer(rerender);

  // Assert
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(granted));
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

it("asks for a fresh grant when a string viewer is recreated after the grant expired", async () => {
  // Arrange
  const { rerender } = await renderViewerShowing(grantFor(-1_000));

  // Act
  recreateViewer(rerender);

  // Assert
  await waitFor(() => expect(fetchRead).toHaveBeenCalledTimes(2));
});

function renderFieldEditor() {
  return renderDisplay(
    <>
      <div id="editor" className="rich-text-editor">
        <div className="tiptap" contentEditable suppressContentEditableWarning>
          <StoredImage alt="Stored image" src={src} />
        </div>
      </div>
      <button type="button">Elsewhere</button>
    </>,
  );
}

const previewStyle = (container: HTMLElement) =>
  container.querySelector("style[data-image-preview]")?.textContent ?? "";

it("keeps private display credentials outside editable editor HTML", async () => {
  // Arrange
  const { container, getByRole } = renderFieldEditor();
  const editable = container.querySelector<HTMLElement>(".tiptap")!;
  await waitFor(() => expect(previewStyle(container)).toContain("temporary"));

  // Act
  editable.focus();

  // Assert
  expect(editable.innerHTML).not.toContain("temporary");
  expect(getByRole("img").getAttribute("src")).toBe(src);
});

it("keeps the editor preview and its canonical source after focus leaves the editor", async () => {
  // Arrange
  const { container, getByRole } = renderFieldEditor();
  const editable = container.querySelector<HTMLElement>(".tiptap")!;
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

it("shares one grant between rich-text displays under the same storage provider", async () => {
  // Arrange
  const granted = grantFor(60_000);

  // Act
  const { getAllByRole } = renderDisplay(
    <>
      {viewer("first")}
      <RichTextImageDisplay>{viewer("second")}</RichTextImageDisplay>
    </>,
  );

  // Assert
  await waitFor(() =>
    expect(getAllByRole("img").map((image) => image.getAttribute("src"))).toEqual([granted, granted]),
  );
  expect(fetchRead).toHaveBeenCalledTimes(1);
});

function FileAnswer() {
  const { displayUrl } = usePrivateStorageDisplayUrl(src);
  return <output>{displayUrl}</output>;
}

it("never serves a rich-text grant to a file reader of the same image", async () => {
  // Arrange
  fetchRead.mockImplementation((_url: string, init: { body: string }) => {
    const field = "richTextImages" in JSON.parse(init.body) ? "rich" : "file";
    const expiresOn = new Date(Date.now() + 60_000).toISOString();
    return Promise.resolve(
      Response.json({ resolved: { [src]: { url: `${src}?grant=${field}`, expiresOn, expiresInSeconds: 60 } } }),
    );
  });

  // Act
  const { getByRole } = renderDisplay(
    <>
      {viewer("first")}
      <FileAnswer />
    </>,
  );

  // Assert
  await waitFor(() => expect(getByRole("status").textContent).toBe(`${src}?grant=file`));
  await waitFor(() => expect(getByRole("img").getAttribute("src")).toBe(`${src}?grant=rich`));
  expect(fetchRead.mock.calls.map(([, init]) => JSON.parse(init.body))).toEqual(
    expect.arrayContaining([
      { formId: "1", richTextImages: [src] },
      { formId: "1", urls: [src] },
    ]),
  );
  expect(fetchRead).toHaveBeenCalledTimes(2);
});
