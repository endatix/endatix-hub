import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { FormRuntimeProvider, useFormRuntime } from "../form-runtime.context";

function renderRuntime(submissionId?: string) {
  const { result } = renderHook(() => useFormRuntime(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <FormRuntimeProvider
        initialState={{
          formId: "1",
          submissionId,
          formAccessJwt: "jwt",
          formAccessJwtExpiresAtUtc: "2030-01-01T00:00:00Z",
        }}
      >
        {children}
      </FormRuntimeProvider>
    ),
  });
  return result.current;
}

describe("FormRuntimeProvider", () => {
  it.each([
    ["is first saved", undefined, "7"],
    ["is replaced by another one", "7", "8"],
  ])("asks for new form access when the response %s", (_name, before, after) => {
    // Arrange
    const { stateRef, updateState } = renderRuntime(before);

    // Act
    updateState({ submissionId: after });

    // Assert
    expect(stateRef.current).toEqual({ formId: "1", submissionId: after });
  });

  it.each([
    ["the same response is saved again", { submissionId: "7" }],
    ["something else changes", { tokenType: "AccessToken" }],
  ])("keeps the form access when %s", (_name, change) => {
    // Arrange
    const { stateRef, updateState } = renderRuntime("7");

    // Act
    updateState(change);

    // Assert
    expect(stateRef.current.formAccessJwt).toBe("jwt");
  });
});
