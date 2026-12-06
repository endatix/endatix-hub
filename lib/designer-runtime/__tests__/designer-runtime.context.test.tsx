import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import {
  DesignerRuntimeProvider,
  useDesignerRuntime,
  useOptionalDesignerRuntime,
  type DesignerRuntimeState,
} from "../designer-runtime.context";

function createWrapper(initialState: DesignerRuntimeState) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <DesignerRuntimeProvider initialState={initialState}>
        {children}
      </DesignerRuntimeProvider>
    );
  };
}

/** Renders the provider with page props that `refresh` replaces, as a revalidated page does. */
function renderWithPageProps(first: DesignerRuntimeState) {
  let props = first;
  const { result, rerender } = renderHook(() => useDesignerRuntime(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <DesignerRuntimeProvider initialState={props}>{children}</DesignerRuntimeProvider>
    ),
  });
  const refresh = (next: DesignerRuntimeState) => {
    props = next;
    rerender();
  };
  return { result, refresh };
}

describe("DesignerRuntimeProvider", () => {
  const initialState: DesignerRuntimeState = {
    formId: "form-1",
    submissionId: "sub-1",
  };

  it("exposes the designer's permissions and scope from the latest initial state on the value", () => {
    // Arrange
    let state: DesignerRuntimeState = { templateId: "t-1", canConvertImages: true, canCreateListCopy: true };
    const { result, rerender } = renderHook(() => useDesignerRuntime(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <DesignerRuntimeProvider initialState={state}>{children}</DesignerRuntimeProvider>
      ),
    });

    // Act
    state = { templateId: "t-1", canConvertImages: false, canCreateListCopy: false };
    rerender();

    // Assert
    expect(result.current).toMatchObject({ templateId: "t-1", canConvertImages: false, canCreateListCopy: false });
  });

  it("follows new page props without remounting and keeps what only the runtime set", () => {
    // Arrange
    const page = renderWithPageProps({ formId: "form-1", formName: "Games", isPublic: false });
    act(() => {
      page.result.current.updateState({ formAccessJwt: "jwt-1" });
    });

    // Act
    page.refresh({ formId: "form-1", formName: "Renamed", isPublic: true });

    // Assert
    const expected = { formId: "form-1", formName: "Renamed", isPublic: true, formAccessJwt: "jwt-1" };
    expect(page.result.current.state).toEqual(expected);
    expect(page.result.current.stateRef.current).toEqual(expected);
  });

  it("keeps a runtime update to a page field when another page field changes", () => {
    // Arrange
    const page = renderWithPageProps({ formId: "form-1", formName: "Games", isPublic: false });
    act(() => {
      page.result.current.updateState({ formName: "Renamed here" });
    });

    // Act
    page.refresh({ formId: "form-1", formName: "Games", isPublic: true });

    // Assert
    expect(page.result.current.state).toMatchObject({ formName: "Renamed here", isPublic: true });
  });

  it("clears a field the new page props no longer carry", () => {
    // Arrange
    const page = renderWithPageProps({ formId: "form-1", folderId: "folder-1" });

    // Act
    page.refresh({ formId: "form-1" });

    // Assert
    expect(page.result.current.state.folderId).toBeUndefined();
  });

  it("keeps the state and revision when the page props re-render with the same values", () => {
    // Arrange
    const page = renderWithPageProps({ formId: "form-1", isPublic: false });
    const before = page.result.current.state;

    // Act
    page.refresh({ formId: "form-1", isPublic: false });

    // Assert
    expect(page.result.current.revision).toBe(0);
    expect(page.result.current.state).toBe(before);
  });

  it("exposes the current state on the value, following updateState", () => {
    // Arrange
    const { result } = renderHook(() => useDesignerRuntime(), {
      wrapper: createWrapper({ formId: "form-1", formName: "Games" }),
    });

    // Act
    act(() => {
      result.current.updateState({ formName: "Renamed" });
    });

    // Assert
    expect(result.current.state).toEqual({ formId: "form-1", formName: "Renamed" });
  });

  it("exposes initial state on stateRef", () => {
    const { result } = renderHook(() => useDesignerRuntime(), {
      wrapper: createWrapper(initialState),
    });

    expect(result.current.stateRef.current).toEqual(initialState);
  });

  it("clones initial state so later mutations do not affect the ref seed", () => {
    const seed: DesignerRuntimeState = { formId: "form-1" };
    const { result } = renderHook(() => useDesignerRuntime(), {
      wrapper: createWrapper(seed),
    });

    seed.formId = "mutated";

    expect(result.current.stateRef.current.formId).toBe("form-1");
  });

  it("merges partial updates into stateRef via updateState", () => {
    const { result } = renderHook(() => useDesignerRuntime(), {
      wrapper: createWrapper(initialState),
    });

    act(() => {
      result.current.updateState({
        formAccessJwt: "jwt-1",
        formAccessJwtExpiresAtUtc: "2026-12-31T00:00:00Z",
      });
    });

    expect(result.current.stateRef.current).toEqual({
      ...initialState,
      formAccessJwt: "jwt-1",
      formAccessJwtExpiresAtUtc: "2026-12-31T00:00:00Z",
    });
  });

  it("bumps revision when updateState is called", () => {
    const { result } = renderHook(() => useDesignerRuntime(), {
      wrapper: createWrapper(initialState),
    });

    expect(result.current.revision).toBe(0);

    act(() => {
      result.current.updateState({ formName: "Updated" });
    });

    expect(result.current.revision).toBe(1);
    expect(result.current.stateRef.current.formName).toBe("Updated");
  });

  it("keeps the same stateRef object across updates", () => {
    const { result } = renderHook(() => useDesignerRuntime(), {
      wrapper: createWrapper(initialState),
    });

    const refBefore = result.current.stateRef;

    act(() => {
      result.current.updateState({ templateId: "tpl-1" });
    });

    expect(result.current.stateRef).toBe(refBefore);
    expect(result.current.stateRef.current.templateId).toBe("tpl-1");
  });
});

describe("useDesignerRuntime", () => {
  it("throws when used outside DesignerRuntimeProvider", () => {
    expect(() => renderHook(() => useDesignerRuntime())).toThrow(
      "useDesignerRuntime must be used within a DesignerRuntimeProvider",
    );
  });
});

describe("useOptionalDesignerRuntime", () => {
  it("returns null when used outside DesignerRuntimeProvider", () => {
    const { result } = renderHook(() => useOptionalDesignerRuntime());

    expect(result.current).toBeNull();
  });

  it("returns context when used inside DesignerRuntimeProvider", () => {
    const { result } = renderHook(() => useOptionalDesignerRuntime(), {
      wrapper: createWrapper({ formId: "form-2" }),
    });

    expect(result.current).not.toBeNull();
    expect(result.current?.stateRef.current.formId).toBe("form-2");
  });
});
