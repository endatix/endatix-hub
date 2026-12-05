// @vitest-environment jsdom
import { createFieldEditor } from "../ui/field-editor";
import { inlineImage } from "../ui/image-settings-target";
import { paste } from "./field-fixture";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { insertUploadedContent } from "../ui/insert-uploaded-content";
import {
  bindImageTransfers,
  type ImageTransfer,
} from "../ui/image-transfers";

describe("Rich text image insertion", () => {
  it("keeps text typed inside the selection while a replacement uploads", async () => {
    // Arrange
    const editor = setupEditor();
    const transfer = Promise.withResolvers<HTMLTemplateElement>();
    const pending = insertUploadedContent(editor, { from: 1, to: 5 }, {
      load: () => transfer.promise, signal: new AbortController().signal,
    });

    // Act
    editor.commands.insertContentAt(3, "new");
    const template = document.createElement("template");
    template.innerHTML = '<img src="https://storage.test/image.png">';
    transfer.resolve(template);
    await pending;

    // Assert
    expect(editor.getHTML()).toBe('<p><img src="https://storage.test/image.png">new Right</p>');
    editor.commands.undo();
    expect(editor.getText()).toBe("Lenewft Right");
  });

  it("preserves typing while the transfer is pending and undoes only the insertion", async () => {
    const editor = setupEditor();
    const transfer = Promise.withResolvers<HTMLTemplateElement>();
    const controller = new AbortController();
    const pending = insertUploadedContent(
      editor,
      { from: 6, to: 6 },
      {
        load: () => transfer.promise,
        signal: controller.signal,
      },
    );
    editor.commands.insertContentAt(1, "More ");
    const template = document.createElement("template");
    template.innerHTML = '<img src="https://storage.test/image.png">';
    transfer.resolve(template);
    await pending;
    expect(editor.getHTML()).toBe('<p>More Left <img src="https://storage.test/image.png">Right</p>');
    editor.commands.undo();
    expect(editor.getText()).toBe("More Left Right");
  });
});

const image = new File(["synthetic"], "image.png", { type: "image/png" });
const canonical = "https://storage.test/content/f/example.png";

it.each([false, true])("matches mixed clipboard bytes to their original occurrences (redundant file: %s)", async redundant => {
  // Arrange
  const editor = setupEditor();
  const first = new File(["first"], "First.png", { type: "image/png" });
  const second = new File(["second"], "Second.png", { type: "image/png" });
  const third = new File(["third"], "Third.png", { type: "image/png" });
  const store = vi.fn(async (file: File) => `https://storage.test/${await file.text()}.png`);
  const error = vi.spyOn(toast, "error");
  const stop = bindImageTransfers(editor, store, { publish: () => {} });

  // Act
  paste(editor, 'Before<img src="data:image/png;base64,Zmlyc3Q=">Middle<img src="cid:two"><img src="cid:three">After',
    redundant ? [first, second, third] : [second, third]);

  // Assert
  await vi.waitFor(() => expect(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")).toHaveLength(3));
  expect(Array.from(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]"), img => img.src)).toEqual([
    "https://storage.test/first.png", "https://storage.test/second.png", "https://storage.test/third.png",
  ]);
  expect(editor.getText()).toBe("Left BeforeMiddleAfterRight");
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
  stop();
});

function setupEditor() {
  const editor = createFieldEditor({ element: document.body.appendChild(document.createElement("div")), content: "Left Right" });
  editor.commands.setTextSelection(6);
  return editor;
}

it("keeps the text and matched images of a mismatched paste and explains only the dropped images", async () => {
  // Arrange
  const editor = setupEditor();
  const first = new File(["first"], "First.png", { type: "image/png" });
  const store = vi.fn(async (file: File) => `https://storage.test/${await file.text()}.png`);
  const error = vi.spyOn(toast, "error");
  let jobs: ImageTransfer[] = [];
  const stop = bindImageTransfers(editor, store, { publish: next => { jobs = next; } });

  // Act
  paste(editor, '<b>Before</b><img src="data:image/png;base64,Zmlyc3Q="><img src="cid:missing">After', [first]);

  // Assert
  await vi.waitFor(() => expect(editor.getText()).toBe("Left BeforeAfterRight"));
  expect(editor.getHTML()).toContain('<strong>Before</strong><img src="https://storage.test/first.png" alt="First" data-image-label="First">After');
  expect(editor.view.dom.querySelectorAll("img[src]")).toHaveLength(1);
  expect(store).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(expect.stringMatching(/images.*left out/i));
  expect(jobs).toHaveLength(0);
  error.mockRestore();
  stop();
});

it("keeps the text and the other images when a pasted data image is malformed", async () => {
  // Arrange
  const editor = setupEditor();
  const store = vi.fn(async (file: File) => `https://storage.test/${file.name}`);
  const error = vi.spyOn(toast, "error");
  const stop = bindImageTransfers(editor, store, { publish: () => {} });

  // Act
  paste(editor, 'Before<img src="data:image/png;base64,%%%"><img src="cid:one">After', [image]);

  // Assert
  await vi.waitFor(() => expect(editor.getText()).toBe("Left BeforeAfterRight"));
  expect(Array.from(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]"), img => img.src)).toEqual(["https://storage.test/image.png"]);
  expect(error).toHaveBeenCalledWith(expect.stringMatching(/images.*left out/i));
  error.mockRestore();
  stop();
});

it("inserts clipboard HTML without script or event handlers and still matches Word and Outlook images", async () => {
  // Arrange
  const editor = setupEditor();
  const word = new File(["word"], "image001.png", { type: "image/png" });
  const outlook = new File(["outlook"], "image002.png", { type: "image/png" });
  const store = vi.fn(async (file: File) => `https://storage.test/${await file.text()}.png`);
  const stop = bindImageTransfers(editor, store, { publish: () => {} });
  const html = '<p><b>Before</b><img src="x" onerror="window.__pasteRan = 1">'
    + '<script>window.__pasteRan = 2</script>'
    + '<img src="file:///C:/Users/a/AppData/Local/Temp/msohtmlclip1/01/clip_image001.png">'
    + '<a href="javascript:window.__pasteRan = 3">link</a>'
    + '<img src="cid:image002.png@01DA0000.00000000">After</p>';

  // Act
  paste(editor, html, [word, outlook]);

  // Assert
  await vi.waitFor(() => expect(store).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(editor.getText()).toContain("Before"));
  expect(editor.getHTML()).not.toMatch(/<script|onerror|javascript:/i);
  const images = Array.from(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]"));
  expect(images.map(img => img.getAttribute("src"))).toEqual([
    "x", "https://storage.test/word.png", "https://storage.test/outlook.png",
  ]);
  expect(images.some(img => img.hasAttribute("onerror"))).toBe(false);
  expect(editor.getText()).toBe("Left BeforelinkAfterRight");
  expect((window as { __pasteRan?: number }).__pasteRan).toBeUndefined();
  stop();
});

describe("Rich text image input", () => {
  it.each([
    ["", "Reef survey"],
    ['alt="Authored label"', "Authored label"],
    ['alt=""', ""],
  ])("keeps authored alt on mixed paste and suggests a name only when absent (%s)", async (attribute, expected) => {
    const editor = setupEditor();
    const file = new File(["pixels"], "Reef_survey.png", { type: "image/png" });
    const stop = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
    paste(editor, `<strong>Caption</strong><img ${attribute} src="cid:1">`, [file]);
    await vi.waitFor(() => expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.getAttribute("alt")).toBe(expected));
    expect(editor.view.dom.querySelector("strong")?.textContent).toBe("Caption");
    stop();
  });
  it("uses the original file name for a new image even when storage returns an opaque key", async () => {
    const editor = setupEditor();
    const stop = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
    editor.commands.setTextSelection(1);
    paste(editor, "", [new File(["pixels"], "Harbor_at-sunset.png", {type:"image/png"})]);
    await vi.waitFor(() => expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.alt).toBe("Harbor at sunset"));
    stop();
  });
  it("stores only the image types the editor accepts", async () => {
    // Arrange
    const editor = setupEditor();
    const store = vi.fn(async (file: File) => `https://storage.test/${file.name}`);
    const stop = bindImageTransfers(editor, store, { publish: () => {} });
    const svg = new File(["<svg/>"], "vector.svg", { type: "image/svg+xml" });
    const heic = new File(["heic"], "photo.heic", { type: "image/heic" });

    // Act
    paste(editor, "", [svg, image, heic]);
    paste(editor, 'Before<img src="data:image/svg+xml;base64,PHN2Zy8+">After', []);

    // Assert
    await vi.waitFor(() => expect(editor.getText()).toContain("BeforeAfter"));
    await vi.waitFor(() => expect(editor.view.dom.querySelectorAll("img[src]")).toHaveLength(1));
    expect(store).toHaveBeenCalledTimes(1);
    expect(store).toHaveBeenCalledWith(image, expect.objectContaining({ storedBytes: expect.any(Function) }));
    stop();
  });

  it("keeps mixed paste and surrounding text intact across failure and retry", async () => {
    const editor = setupEditor();
    const store = vi
      .fn()
      .mockRejectedValueOnce(Error())
      .mockResolvedValue(canonical);
    let jobs: ImageTransfer[] = [];
    const stop = bindImageTransfers(editor, store, {
      publish: (next) => {
        jobs = next;
      },
    });
    paste(editor, '<b>Before</b><img src="cid:1" width="60">After', [image]);
    await vi.waitFor(() => expect(jobs[0].retry).toBeDefined());
    expect(editor.getText()).toBe("Left Right");
    jobs[0].retry?.();
    await vi.waitFor(() => expect(jobs).toHaveLength(0));
    expect(editor.getHTML()).toContain(
      `<strong>Before</strong><img src="${canonical}" width="60">After`,
    );
    expect(store).toHaveBeenCalledWith(image, expect.objectContaining({ storedBytes: expect.any(Function) }));
    stop();
  });

  it("ignores a completed PUT after the author cancels a file-only paste", async () => {
    const editor = setupEditor();
    const transfer = Promise.withResolvers<string>();
    let jobs: ImageTransfer[] = [];
    const stop = bindImageTransfers(
      editor,
      () => transfer.promise,
      {
        publish: (next) => {
          jobs = next;
        },
      },
    );
    paste(editor, "", [image]);
    jobs[0].cancel();
    transfer.resolve(canonical);
    await vi.waitFor(() => expect(jobs).toHaveLength(0));
    expect(editor.getText()).toBe("Left Right");
    stop();
  });

  it("swallows a dropped file it does not accept, so the browser does not open it", () => {
    // Arrange
    const editor = setupEditor();
    const store = vi.fn();
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ pos: 6, inside: 0, affinity: 0 });
    const stop = bindImageTransfers(editor, store, { publish: () => {} });
    const event = new MouseEvent("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { files: [new File(["gif"], "Loop.gif", { type: "image/gif" })] } });

    // Act
    editor.view.dom.dispatchEvent(event);

    // Assert
    expect(event.defaultPrevented).toBe(true);
    expect(store).not.toHaveBeenCalled();
    expect(editor.getText()).toBe("Left Right");
    stop();
  });

  it("pastes nothing for a file it does not accept, not even the file name the clipboard carries", () => {
    // Arrange
    const editor = setupEditor();
    const store = vi.fn();
    const stop = bindImageTransfers(editor, store, { publish: () => {} });
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: { files: [new File(["gif"], "Loop.gif", { type: "image/gif" })], getData: (type: string) => type === "text/plain" ? "Loop.gif" : "" },
    });

    // Act
    editor.view.dom.dispatchEvent(event);

    // Assert
    expect(event.defaultPrevented).toBe(true);
    expect(store).not.toHaveBeenCalled();
    expect(editor.getText()).toBe("Left Right");
    stop();
  });

  it("drops a file at the pointer's document position", async () => {
    const editor = setupEditor();
    const point = document.createRange();
    point.setStart(editor.view.dom.querySelector("p")!.firstChild!, 5);
    point.collapse(true);
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ pos: editor.view.posAtDOM(point.startContainer, point.startOffset), inside: 0, affinity: 0 });
    const stop = bindImageTransfers(
      editor,
      async () => canonical,
      { publish: () => {} },
    );
    try {
      const event = new MouseEvent("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", {
        value: { files: [new File(["pixels"], "River_bank.png", {type:"image/png"})] },
      });
      editor.view.dom.dispatchEvent(event);
      await vi.waitFor(() => expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.alt).toBe("River bank"));
      expect(editor.view.dom.querySelector("p")?.firstChild?.textContent).toBe("Left ");
      expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.src).toBe(canonical);
    } finally {
      stop();
    }
  });

  it("uses the clipboard file name for file-only paste", async () => {
    const editor = setupEditor();
    const stop = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
    paste(editor, "", [new File(["pixels"], "North-trail.png", {type:"image/png"})]);
    await vi.waitFor(() => expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.alt).toBe("North trail"));
    stop();
  });

  it.each(["cancel file paste", "unmount paste", "complete file paste"])(
    "%s schedules only the remaining images still requested",
    async (action) => {
      const editor = setupEditor();
      const first = Promise.withResolvers<string>();
      const store = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(canonical);
      let jobs: ImageTransfer[] = [];
      const unmount = bindImageTransfers(editor, store, { publish: next => { jobs = next; } });
      const files = [image, new File(["second"], "second.png", { type: "image/png" })];
      if (action === "unmount paste") {
        paste(editor, '<img src="cid:1"><img src="cid:2">', files);
      } else {
        paste(editor, "", files);
      }
      await vi.waitFor(() => expect(store).toHaveBeenCalledTimes(1));
      if (action === "unmount paste") unmount();
      if (action === "cancel file paste") jobs[0].cancel();
      first.resolve(canonical);
      await vi.waitFor(() => expect(jobs).toHaveLength(0));
      expect(store).toHaveBeenCalledTimes(action === "complete file paste" ? 2 : 1);
      expect(editor.view.dom.querySelectorAll<HTMLImageElement>("img[src]")).toHaveLength(action === "complete file paste" ? 2 : 0);
      unmount();
    },
  );

  it("retains inline file paste when storage is disabled", async () => {
    const editor = setupEditor();
    const binding = bindImageTransfers(editor, inlineImage, { publish: () => {} });
    paste(editor, "", [image]);
    await vi.waitFor(() =>
      expect(editor.view.dom.querySelector<HTMLImageElement>("img[src]")?.src).toMatch(
        /^data:image\/png;base64,/,
      ),
    );
    binding();
  });
});
