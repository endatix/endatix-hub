import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const setup = { fail: false, imports: 0 };

function mockSetupModule() {
  vi.doMock("../monaco-setup", () => {
    setup.imports += 1;
    if (setup.fail) throw new Error("chunk failed");
    return { monaco: { editor: { setTheme: vi.fn() } } };
  });
}

async function freshLoader() {
  vi.resetModules();
  mockSetupModule();
  return import("../load-monaco");
}

beforeEach(() => {
  setup.fail = false;
  setup.imports = 0;
});
afterEach(() => {
  delete (window as { monaco?: unknown }).monaco;
  vi.useRealTimers();
});

describe("loadMonaco", () => {
  it("imports Monaco once and exposes it as window.monaco for Creator", async () => {
    const { loadMonaco, loadedMonaco } = await freshLoader();

    const [first, second] = await Promise.all([loadMonaco(), loadMonaco()]);

    expect(first).toBe(second);
    expect(loadedMonaco()).toBe(first);
    expect(setup.imports).toBe(1);
  });

  it("tries again after a failed load", async () => {
    setup.fail = true;
    const { loadMonaco } = await freshLoader();
    await expect(loadMonaco()).rejects.toThrow();

    setup.fail = false;
    vi.resetModules();
    mockSetupModule();

    await expect(loadMonaco()).resolves.toBeDefined();
  });
});

describe("warmMonaco", () => {
  it("starts the load when the browser is idle, and not after cleanup", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", (fn: () => void) => setTimeout(fn, 50));
    vi.stubGlobal("cancelIdleCallback", (id: number) => clearTimeout(id));
    const { warmMonaco, loadedMonaco } = await freshLoader();

    warmMonaco()();
    await vi.runAllTimersAsync();
    expect(loadedMonaco()).toBeUndefined();

    warmMonaco();
    await vi.runAllTimersAsync();
    await vi.waitFor(() => expect(loadedMonaco()).toBeDefined());
    vi.unstubAllGlobals();
  });
});

describe("monacoThemeName", () => {
  it("follows the Hub's light and dark palettes", async () => {
    const { monacoThemeName } = await import("../monaco-theme");
    expect(monacoThemeName("dark")).toBe("endatix-dark");
    expect(monacoThemeName("light")).toBe("endatix-light");
    expect(monacoThemeName(undefined)).toBe("endatix-light");
  });
});
