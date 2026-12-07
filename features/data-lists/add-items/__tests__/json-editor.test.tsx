import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { TelemetryLogger } from "@/features/telemetry";
import { JsonEditor } from "../../ui/json-editor";

vi.mock("next-themes", () => ({
  useTheme: vi.fn(() => ({
    theme: "light",
    resolvedTheme: "light",
  })),
}));

const loadMonaco = vi.hoisted(() => vi.fn(() => new Promise<never>(() => {})));
vi.mock("@/lib/survey-features/json-editor/load-monaco", () => ({
  loadMonaco,
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn() },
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
  const created: Record<string, unknown>[] = [];
  const monaco = {
    MarkerSeverity: { Error: 8, Warning: 4 },
    editor: {
      create: (_: unknown, options: { value: string }) => {
        created.push(options);
        value = options.value;
        return instance;
      },
      setTheme: vi.fn(),
      setModelMarkers: vi.fn(),
      EditorOption: { lineHeight: 1 },
    },
  };
  return { monaco, instance, created };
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

  it("renders with custom style when provided", () => {
    const customStyle = { height: "300px" };
    const { container } = render(
      <JsonEditor value="" onChange={vi.fn()} style={customStyle} />,
    );

    vi.runAllTimers();

    const div = container.querySelector("div.overflow-hidden");
    const style = div?.getAttribute("style");
    expect(style).toContain("height: 300px");
  });

  it("accepts value and onChange props", () => {
    const handleChange = vi.fn();
    const initialValue = '{"key": "value"}';

    render(<JsonEditor value={initialValue} onChange={handleChange} />);

    vi.runAllTimers();

    expect(handleChange).toBeDefined();
  });

  it("accepts errors prop with annotations", () => {
    const errors = [
      { row: 0, column: 0, text: "Error 1", type: "error" },
      { row: 1, column: 5, text: "Error 2", type: "error" },
    ];

    const { container } = render(
      <JsonEditor value="" onChange={vi.fn()} errors={errors} />,
    );

    vi.runAllTimers();

    const div = container.querySelector("div.overflow-hidden");
    expect(div).not.toBeNull();
  });

  it("accepts activeError prop", () => {
    const activeError = { row: 2, column: 5 };

    render(
      <JsonEditor value="" onChange={vi.fn()} activeError={activeError} />,
    );

    vi.runAllTimers();

    expect(activeError).toBeDefined();
  });

  it("accepts errors and activeError together", () => {
    const errors = [{ row: 0, column: 0, text: "Error 1", type: "error" }];
    const activeError = { row: 0, column: 0 };

    const { container } = render(
      <JsonEditor
        value="[{}]"
        onChange={vi.fn()}
        errors={errors}
        activeError={activeError}
      />,
    );

    vi.runAllTimers();

    const div = container.querySelector("div.overflow-hidden");
    expect(div).not.toBeNull();
  });

  it("falls back to a plain text box and logs when Monaco cannot load", async () => {
    vi.useRealTimers();
    loadMonaco.mockRejectedValueOnce(new Error("chunk failed"));
    const onChange = vi.fn();

    render(<JsonEditor value='{"a":1}' onChange={onChange} />);

    const box = await screen.findByRole("textbox", { name: "JSON" });
    expect((box as HTMLTextAreaElement).value).toBe('{"a":1}');
    expect(TelemetryLogger.error).toHaveBeenCalledWith(
      "Failed to load the JSON editor",
      expect.any(Error),
    );
  });

  it("shows line numbers and wraps long lines", async () => {
    vi.useRealTimers();
    const { monaco, created } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);
    render(<JsonEditor value='{"a":1}' onChange={vi.fn()} />);
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).not.toHaveProperty("lineNumbers", "off");
    expect(created[0]).toHaveProperty("wordWrap", "on");
  });

  it("reports the author's edits but not a value the parent sets", async () => {
    vi.useRealTimers();
    const { monaco, instance } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);
    const onChange = vi.fn();
    const { rerender } = render(<JsonEditor value='{"a":1}' onChange={onChange} />);
    await waitFor(() => expect(instance.getValue()).toBe('{"a":1}'));

    instance.setValue('{"a":2}');
    expect(onChange).toHaveBeenLastCalledWith('{"a":2}');

    onChange.mockClear();
    rerender(<JsonEditor value='{"b":1}' onChange={onChange} />);
    await waitFor(() => expect(instance.getValue()).toBe('{"b":1}'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("marks errors and follows readOnly once Monaco has loaded", async () => {
    vi.useRealTimers();
    const { monaco, instance } = fakeMonaco();
    loadMonaco.mockResolvedValueOnce(monaco as never);
    const errors = [{ row: 0, column: 2, text: "Bad", type: "error" }];
    const { rerender } = render(
      <JsonEditor value="[1]" onChange={vi.fn()} errors={errors} />,
    );

    await waitFor(() =>
      expect(monaco.editor.setModelMarkers).toHaveBeenLastCalledWith(
        expect.anything(),
        "endatix-json-editor",
        [expect.objectContaining({ startLineNumber: 1, startColumn: 3, message: "Bad", severity: 8 })],
      ),
    );
    rerender(<JsonEditor value="[1]" onChange={vi.fn()} errors={errors} readOnly />);
    await waitFor(() =>
      expect(instance.updateOptions).toHaveBeenLastCalledWith({ readOnly: true }),
    );
  });

  it("fits its height to the content between minLines and maxLines", async () => {
    vi.useRealTimers();
    let contentHeight = 40;
    let onSize: () => void = () => {};
    const editor = {
      getOption: () => 10,
      getContentHeight: () => contentHeight,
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
      editor: { create: () => editor, setTheme: vi.fn(), EditorOption: { lineHeight: 1 } },
    } as never);

    const { container } = render(
      <JsonEditor value="" onChange={vi.fn()} minLines={6} maxLines={12} />,
    );
    const div = container.querySelector<HTMLDivElement>("div.overflow-hidden")!;

    await waitFor(() => expect(div.style.height).toBe("68px"));
    // Between the limits, the content plus the 1px border above and below, so nothing scrolls.
    contentHeight = 90;
    onSize();
    expect(div.style.height).toBe("92px");
    contentHeight = 500;
    onSize();
    expect(div.style.height).toBe("128px");
  });
});
