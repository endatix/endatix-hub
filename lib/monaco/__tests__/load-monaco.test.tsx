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
    // Arrange
    const { loadMonaco, loadedMonaco } = await freshLoader();

    // Act
    const [first, second] = await Promise.all([loadMonaco(), loadMonaco()]);

    // Assert
    expect(first).toBe(second);
    expect(loadedMonaco()).toBe(first);
    expect(setup.imports).toBe(1);
  });

  it("tries again after a failed load", async () => {
    // Arrange
    setup.fail = true;
    const { loadMonaco } = await freshLoader();
    await expect(loadMonaco()).rejects.toThrow();
    setup.fail = false;
    vi.resetModules();
    mockSetupModule();

    // Act
    const loading = loadMonaco();

    // Assert
    await expect(loading).resolves.toBeDefined();
  });
});

describe("warmMonaco", () => {
  function idleAfter50ms() {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", (fn: () => void) =>
      setTimeout(fn, 50),
    );
    vi.stubGlobal("cancelIdleCallback", (id: number) => clearTimeout(id));
  }

  it("starts the load when the browser is idle", async () => {
    // Arrange
    idleAfter50ms();
    const { warmMonaco, loadedMonaco } = await freshLoader();

    // Act
    warmMonaco();
    await vi.runAllTimersAsync();

    // Assert
    await vi.waitFor(() => expect(loadedMonaco()).toBeDefined());
  });

  it("does not start the load after cleanup", async () => {
    // Arrange
    idleAfter50ms();
    const { warmMonaco, loadedMonaco } = await freshLoader();

    // Act
    warmMonaco()();
    await vi.runAllTimersAsync();

    // Assert
    expect(loadedMonaco()).toBeUndefined();
    expect(setup.imports).toBe(0);
  });
});

describe("monacoThemeName", () => {
  it("follows the Hub's light and dark palettes", async () => {
    // Arrange
    const { monacoThemeName } = await import("../monaco-theme");

    // Act
    const names = [
      monacoThemeName("dark"),
      monacoThemeName("light"),
      monacoThemeName(undefined),
    ];

    // Assert
    expect(names).toEqual(["endatix-dark", "endatix-light", "endatix-light"]);
  });
});
