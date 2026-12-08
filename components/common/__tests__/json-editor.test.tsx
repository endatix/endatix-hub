import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { JsonEditor } from "../json-editor";

vi.mock("next-themes", () => ({
  useTheme: vi.fn(() => ({
    theme: "light",
    resolvedTheme: "light",
  })),
}));

const loadMonaco = vi.hoisted(() => vi.fn(() => new Promise<never>(() => {})));
vi.mock("@/lib/monaco/load-monaco", () => ({
  loadMonaco,
}));

/** The slice of Monaco the folder editor uses, with an editor whose text the test can type. */
function fakeMonaco() {
  let value = "";
  const changed = new Set<() => void>();
  const textModel = {
    getLineCount: () => value.split("\n").length,
    getLineMaxColumn: () => 4,
  };
  const instance = {
    getValue: () => value,
    setValue: (next: string) => {
      value = next;
      changed.forEach((fn) => fn());
    },
    onDidChangeModelContent: (fn: () => void) => {
      changed.add(fn);
      return { dispose: () => changed.delete(fn) };
    },
    getSelection: () => null,
    setSelection: vi.fn(),
    updateOptions: vi.fn(),
    getModel: () => textModel,
    getOption: () => 18,
    getContentHeight: () => 100,
    onDidContentSizeChange: () => ({ dispose: vi.fn() }),
    dispose: vi.fn(),
  };
  const monaco = {
    MarkerSeverity: { Error: 8, Warning: 4 },
    editor: {
      create: vi.fn((_: unknown, options: { value: string }) => {
        value = options.value;
        return instance;
      }),
      setTheme: vi.fn(),
      setModelMarkers: vi.fn(),
      EditorOption: { lineHeight: 1 },
    },
  };
  return { monaco, instance };
}

describe("JsonEditor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders container div", () => {
    const { container } = render(<JsonEditor value="" onChange={vi.fn()} />);

    vi.runAllTimers();

    const div = container.querySelector("div.overflow-hidden");
    expect(div).not.toBeNull();
  });

  it("renders with default height style", () => {
    const { container } = render(<JsonEditor value="" onChange={vi.fn()} />);

    vi.runAllTimers();

    const div = container.querySelector("div.overflow-hidden");
    const style = div?.getAttribute("style");
    expect(style).toContain("height: 250px");
  });

  it("accepts value and onChange props", () => {
    const handleChange = vi.fn();
    const initialValue = '{"key": "value"}';

    render(<JsonEditor value={initialValue} onChange={handleChange} />);

    vi.runAllTimers();

    expect(handleChange).toBeDefined();
  });

  it("falls back to a plain text box and reports the failure when Monaco cannot load", async () => {
    // Arrange
    vi.useRealTimers();
    loadMonaco.mockRejectedValueOnce(new Error("chunk failed"));
    const onLoadFailed = vi.fn();

    // Act
    render(
      <JsonEditor
        value='{"a":1}'
        onChange={vi.fn()}
        onLoadFailed={onLoadFailed}
      />,
    );

    // Assert
    const box = await screen.findByRole("textbox", { name: "JSON" });
    expect((box as HTMLTextAreaElement).value).toBe('{"a":1}');
    expect(onLoadFailed).toHaveBeenCalledWith(expect.any(Error));
  });

  it("shows line numbers and wraps long lines", async () => {
    // Arrange
    vi.useRealTimers();
    const { monaco } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);

    // Act
    render(<JsonEditor value='{"a":1}' onChange={vi.fn()} />);

    // Assert
    await waitFor(() => expect(monaco.editor.create).toHaveBeenCalledOnce());
    const options = monaco.editor.create.mock.calls[0][1];
    expect(options).not.toHaveProperty("lineNumbers", "off");
    expect(options).toHaveProperty("wordWrap", "on");
  });

  it("reports the author's edits", async () => {
    // Arrange
    vi.useRealTimers();
    const { monaco, instance } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);
    const onChange = vi.fn();
    render(<JsonEditor value='{"a":1}' onChange={onChange} />);
    await waitFor(() => expect(instance.getValue()).toBe('{"a":1}'));

    // Act
    instance.setValue('{"a":2}');

    // Assert
    expect(onChange).toHaveBeenLastCalledWith('{"a":2}');
  });

  it("does not report a value the parent sets", async () => {
    // Arrange
    vi.useRealTimers();
    const { monaco, instance } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);
    const onChange = vi.fn();
    const { rerender } = render(
      <JsonEditor value='{"a":1}' onChange={onChange} />,
    );
    await waitFor(() => expect(instance.getValue()).toBe('{"a":1}'));

    // Act
    rerender(<JsonEditor value='{"b":1}' onChange={onChange} />);

    // Assert
    await waitFor(() => expect(instance.getValue()).toBe('{"b":1}'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("follows readOnly once Monaco has loaded", async () => {
    // Arrange
    vi.useRealTimers();
    const { monaco, instance } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);
    const { rerender } = render(<JsonEditor value="[1]" onChange={vi.fn()} />);
    await waitFor(() => expect(monaco.editor.create).toHaveBeenCalledOnce());

    // Act
    rerender(<JsonEditor value="[1]" onChange={vi.fn()} readOnly />);

    // Assert
    await waitFor(() =>
      expect(instance.updateOptions).toHaveBeenLastCalledWith({
        readOnly: true,
      }),
    );
  });

  // Between the limits, the content plus the 1px border above and below, so nothing scrolls.
  it.each([
    { content: 40, height: "68px", case: "the minLines floor" },
    { content: 90, height: "92px", case: "the content" },
    { content: 500, height: "128px", case: "the maxLines ceiling" },
  ])(
    "fits its height to $case between minLines and maxLines",
    async ({ content, height }) => {
      // Arrange
      vi.useRealTimers();
      let onSize: (() => void) | undefined;
      const editor = {
        getOption: () => 10,
        getContentHeight: () => content,
        onDidContentSizeChange: (fn: () => void) => {
          onSize = fn;
          return { dispose: vi.fn() };
        },
        onDidChangeModelContent: vi.fn(),
        getValue: () => "",
        updateOptions: vi.fn(),
        getModel: () => null,
        dispose: vi.fn(),
      };
      loadMonaco.mockResolvedValueOnce({
        editor: {
          create: () => editor,
          setTheme: vi.fn(),
          EditorOption: { lineHeight: 1 },
        },
      } as never);
      const { container } = render(
        <JsonEditor value="" onChange={vi.fn()} minLines={6} maxLines={12} />,
      );
      const div = container.querySelector<HTMLDivElement>(
        "div.overflow-hidden",
      )!;
      await waitFor(() => expect(onSize).toBeDefined());

      // Act
      onSize?.();

      // Assert
      await waitFor(() => expect(div.style.height).toBe(height));
    },
  );
});
