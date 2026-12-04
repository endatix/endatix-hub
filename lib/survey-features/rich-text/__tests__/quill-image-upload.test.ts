// @vitest-environment jsdom
import Quill, { Delta } from "quill";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { insertUploadedContent } from "../ui/insert-uploaded-content";
import "../ui/responsive-image";
import {
  bindImageTransfers,
  type ImageTransfer,
} from "../ui/quill-image-transfers";

describe("Quill image insertion", () => {
  it("preserves typing while the transfer is pending and undoes only the insertion", async () => {
    const editor = new Quill(document.createElement("div"));
    editor.setText("Left Right");
    const transfer = Promise.withResolvers<Delta>();
    const controller = new AbortController();
    const pending = insertUploadedContent(
      editor,
      { index: 5, length: 0 },
      {
        load: () => transfer.promise,
        signal: controller.signal,
      },
    );
    editor.insertText(0, "More ", "user");
    transfer.resolve(
      new Delta().insert({ image: "https://storage.test/image.png" }),
    );
    await pending;
    expect(editor.getContents().ops).toEqual([
      { insert: "More Left " },
      { insert: { image: "https://storage.test/image.png" } },
      { insert: "Right\n" },
    ]);
    editor.history.undo();
    expect(editor.getText()).toBe("More Left Right\n");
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
  await vi.waitFor(() => expect(editor.root.querySelectorAll("img")).toHaveLength(3));
  expect(Array.from(editor.root.querySelectorAll("img"), img => img.src)).toEqual([
    "https://storage.test/first.png", "https://storage.test/second.png", "https://storage.test/third.png",
  ]);
  expect(editor.getText()).toBe("Left BeforeMiddleAfterRight\n");
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
  stop();
});

function setupEditor() {
  // jsdom provides DOM ranges but has no layout for Quill's focus scrolling.
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  const container = document.body.appendChild(document.createElement("div"));
  const editor = new Quill(container);
  editor.setText("Left Right");
  editor.setSelection(5, 0, "silent");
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
  await vi.waitFor(() => expect(editor.getText()).toBe("Left BeforeAfterRight\n"));
  expect(editor.root.innerHTML).toContain('<strong>Before</strong><img src="https://storage.test/first.png" alt="First" data-image-label="First">After');
  expect(editor.root.querySelectorAll("img")).toHaveLength(1);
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
  await vi.waitFor(() => expect(editor.getText()).toBe("Left BeforeAfterRight\n"));
  expect(Array.from(editor.root.querySelectorAll("img"), img => img.src)).toEqual(["https://storage.test/image.png"]);
  expect(error).toHaveBeenCalledWith(expect.stringMatching(/images.*left out/i));
  error.mockRestore();
  stop();
});

it("hands Quill clipboard HTML without script or event handlers and still matches Word and Outlook images", async () => {
  // Arrange
  const editor = setupEditor();
  const word = new File(["word"], "image001.png", { type: "image/png" });
  const outlook = new File(["outlook"], "image002.png", { type: "image/png" });
  const store = vi.fn(async (file: File) => `https://storage.test/${await file.text()}.png`);
  const convert = vi.spyOn(editor.clipboard, "convert");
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
  const handed = convert.mock.calls.map(([content]) => content?.html ?? "").join("");
  expect(handed).not.toMatch(/<script|onerror|javascript:/i);
  const images = Array.from(editor.root.querySelectorAll("img"));
  expect(images.map(img => img.getAttribute("src"))).toEqual([
    "x", "https://storage.test/word.png", "https://storage.test/outlook.png",
  ]);
  expect(images.some(img => img.hasAttribute("onerror"))).toBe(false);
  expect(editor.getText()).toBe("Left BeforelinkAfterRight\n");
  expect((window as { __pasteRan?: number }).__pasteRan).toBeUndefined();
  convert.mockRestore();
  stop();
});

function paste(editor: Quill, html: string, files: File[]) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files,
      getData: (type: string) => (type === "text/html" ? html : ""),
    },
  });
  editor.root.dispatchEvent(event);
}

describe("Quill image input", () => {
  it.each([
    ["", "Reef survey"],
    ['alt="Authored label"', "Authored label"],
    ['alt=""', ""],
  ])("keeps authored alt on mixed paste and suggests a name only when absent (%s)", async (attribute, expected) => {
    const editor = setupEditor();
    const file = new File(["pixels"], "Reef_survey.png", { type: "image/png" });
    const stop = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
    paste(editor, `<strong>Caption</strong><img ${attribute} src="cid:1">`, [file]);
    await vi.waitFor(() => expect(editor.root.querySelector("img")?.getAttribute("alt")).toBe(expected));
    expect(editor.root.querySelector("strong")?.textContent).toBe("Caption");
    stop();
  });
  it("uses the original file name for a new image even when storage returns an opaque key", async () => {
    const editor = setupEditor();
    const stop = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
    editor.uploader.upload({ index: 0, length: 0 }, [new File(["pixels"], "Harbor_at-sunset.png", {type:"image/png"})]);
    await vi.waitFor(() => expect(editor.root.querySelector("img")?.alt).toBe("Harbor at sunset"));
    stop();
  });
  it("stores only the image types the editor uploader accepts", async () => {
    // Arrange
    const editor = setupEditor();
    const store = vi.fn(async (file: File) => `https://storage.test/${file.name}`);
    const stop = bindImageTransfers(editor, store, { publish: () => {} });
    const svg = new File(["<svg/>"], "vector.svg", { type: "image/svg+xml" });
    const heic = new File(["heic"], "photo.heic", { type: "image/heic" });

    // Act
    editor.uploader.upload({ index: 5, length: 0 }, [svg, image, heic]);
    paste(editor, 'Before<img src="data:image/svg+xml;base64,PHN2Zy8+">After', []);

    // Assert
    await vi.waitFor(() => expect(editor.getText()).toBe("Left BeforeAfterRight\n"));
    await vi.waitFor(() => expect(editor.root.querySelectorAll("img")).toHaveLength(1));
    expect(store).toHaveBeenCalledTimes(1);
    expect(store).toHaveBeenCalledWith(image);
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
    expect(editor.getText()).toBe("Left Right\n");
    jobs[0].retry?.();
    await vi.waitFor(() => expect(jobs).toHaveLength(0));
    expect(editor.root.innerHTML).toContain(
      `<strong>Before</strong><img src="${canonical}" width="60">After`,
    );
    expect(store).toHaveBeenCalledWith(image);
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
    expect(editor.getContents().ops).toEqual([{ insert: "Left Right\n" }]);
    stop();
  });

  it("drops a file at the pointer's document position", async () => {
    const editor = setupEditor();
    const point = document.createRange();
    point.setStart(editor.root.querySelector("p")!.firstChild!, 5);
    point.collapse(true);
    const original = document.caretRangeFromPoint;
    document.caretRangeFromPoint = () => point;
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
      editor.root.dispatchEvent(event);
      await vi.waitFor(() => expect(editor.root.querySelector("img")?.alt).toBe("River bank"));
      expect(editor.getContents().ops[0].insert).toBe("Left ");
      expect(editor.root.querySelector("img")?.src).toBe(canonical);
    } finally {
      stop();
      document.caretRangeFromPoint = original;
    }
  });

  it("uses the clipboard file name for file-only paste", async () => {
    const editor = setupEditor();
    const stop = bindImageTransfers(editor, async () => canonical, { publish: () => {} });
    paste(editor, "", [new File(["pixels"], "North-trail.png", {type:"image/png"})]);
    await vi.waitFor(() => expect(editor.root.querySelector("img")?.alt).toBe("North trail"));
    stop();
  });

  it.each(["cancel drop", "unmount paste", "complete drop"])(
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
        editor.uploader.upload({ index: 5, length: 0 }, files);
      }
      await vi.waitFor(() => expect(store).toHaveBeenCalledTimes(1));
      if (action === "unmount paste") unmount();
      if (action === "cancel drop") jobs[0].cancel();
      first.resolve(canonical);
      await vi.waitFor(() => expect(jobs).toHaveLength(0));
      expect(store).toHaveBeenCalledTimes(action === "complete drop" ? 2 : 1);
      expect(editor.root.querySelectorAll("img")).toHaveLength(action === "complete drop" ? 2 : 0);
      unmount();
    },
  );
});
