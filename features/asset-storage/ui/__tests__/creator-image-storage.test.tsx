import { useContext } from "react";
import { mountedEditor, paste } from "@/lib/survey-features/rich-text/__tests__/field-fixture";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RichTextField } from "@/lib/survey-features/rich-text/ui/rich-text-field";
import { ImageUploadContext, type StoreImage } from "@/lib/survey-features/rich-text/ui/image-upload-context";
import { clientStorageConfig, TEST_CLIENT_STORAGE_CONFIG } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { CreatorImageStorage } from "../creator-image-storage";

function renderEditor(itemType: "form" | "template", isEnabled = true) {
  render(
    <AssetStorageClientProvider config={clientStorageConfig({ isEnabled })}>
      <CreatorImageStorage itemId="123" itemType={itemType}>
        <RichTextField value="Before After" />
      </CreatorImageStorage>
    </AssetStorageClientProvider>,
  );
  return mountedEditor();
}

const image = new File(["pixels"], "example.png", { type: "image/png" });

it.each(["form", "template"] as const)("retries the %s upload and inserts only the unsigned URL", async itemType => {
  // Arrange
  const src = "https://testaccount.blob.core.windows.net/content/example.png";
  const grant = { url: `${src}?sig=temporary`, headers: { "x-ms-blob-type": "BlockBlob" } };
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ detail: "Unavailable" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ uploads: { [image.name]: grant } }))
    .mockResolvedValueOnce(new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", request);
  const editor = renderEditor(itemType);

  // Act
  act(() => { editor.commands.setTextSelection(8); paste(editor, "", [image]); });
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(editor.getText()).toBe("Before After");
  fireEvent.click(retry);

  // Assert
  await waitFor(() => expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.src).toBe(src));
  expect(editor.getText()).toBe("Before After");
  expect(editor.getHTML()).not.toContain("?sig");
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({ itemType, itemId: "123" });
  expect(request.mock.calls[2]).toEqual([grant.url, expect.objectContaining({ method: "PUT", headers: grant.headers })]);
});

it("dismisses a failed image without modifying the rich text", async () => {
  // Arrange
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status: 503 })));
  const editor = renderEditor("form");
  const original = editor.getJSON();

  // Act
  act(() => { editor.commands.setTextSelection({ from: 1, to: 7 }); paste(editor, "", [image]); });
  await screen.findByRole("button", { name: "Retry" });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  // Assert
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  expect(editor.getJSON()).toEqual(original);
});

it("shows why the image upload failed beside Retry and Cancel", async () => {
  // Arrange
  const reason = "File extension is required. Please provide a valid file.";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ uploads: { [image.name]: { error: reason } } })));
  const editor = renderEditor("form");

  // Act
  act(() => paste(editor, "", [image]));

  // Assert
  const status = await screen.findByRole("status");
  await waitFor(() => expect(status.textContent).toContain(reason));
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
});

it("keeps the editor's inline image when storage is disabled", async () => {
  // Arrange
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const editor = renderEditor("form", false);

  // Act
  act(() => { editor.commands.setTextSelection(8); paste(editor, "", [image]); });

  // Assert
  await waitFor(() => expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.src).toMatch(/^data:image\/png;base64,/));
  // The editor inserts the image itself; the transfer's status leaves on React's next render.
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

it("shows a generic failure line instead of the storage provider's response", async () => {
  // Arrange
  const src = "https://testaccount.blob.core.windows.net/content/example.png";
  const grant = { url: `${src}?sig=temporary`, headers: {} };
  const xml = "<Error><Code>SignatureDoesNotMatch</Code><AWSAccessKeyId>AKIAEXAMPLE</AWSAccessKeyId>"
    + "<StringToSign>PUT\n\nimage/png</StringToSign></Error>";
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ uploads: { [image.name]: grant } }))
    .mockResolvedValueOnce(new Response(xml, { status: 400 })));
  const editor = renderEditor("form");

  // Act
  act(() => paste(editor, "", [image]));

  // Assert
  await screen.findByRole("button", { name: "Retry" });
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("Image upload failed.RetryCancel");
  expect(status.textContent).not.toMatch(/AKIA|SignatureDoesNotMatch|StringToSign/);
});

it.each([
  { kind: "original size", options: { originalSize: true }, questionName: "embedded-images", resized: false },
  { kind: "default", options: undefined, questionName: "rich-text", resized: true },
])("stores a $kind image with its question name and resize setting", async ({ options, questionName, resized }) => {
  // Arrange
  const src = "https://testaccount.blob.core.windows.net/content/example.png";
  const request = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.includes("resize-image")) return new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } });
    if (url.includes("upload-urls")) return Response.json({ uploads: { [image.name]: { url: `${src}?sig=t`, headers: {} } } });
    return new Response(null, { status: 201 });
  });
  vi.stubGlobal("fetch", request);
  let store: StoreImage | null = null;
  function Capture() {
    store = useContext(ImageUploadContext);
    return null;
  }
  render(
    <AssetStorageClientProvider config={clientStorageConfig({ imageConfig: { ...TEST_CLIENT_STORAGE_CONFIG.imageConfig!, isResizeEnabled: true } })}>
      <CreatorImageStorage itemId="123" itemType="form"><Capture /></CreatorImageStorage>
    </AssetStorageClientProvider>,
  );

  const stored: number[] = [];

  // Act
  const url = await store!(image, { ...options, storedBytes: (bytes) => stored.push(bytes.byteLength) });

  // Assert
  const urls = request.mock.calls.map(([called]) => String(called));
  const grant = request.mock.calls.find(([called]) => called.includes("upload-urls"))?.[1];
  expect(url).toBe(src);
  expect(urls.some((called) => called.includes("resize-image"))).toBe(resized);
  expect(JSON.parse(String(grant?.body))).toMatchObject({ questionName });
  expect(stored).toEqual([resized ? 1 : image.size]);
});
