import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createFormAccessToken } from "@/lib/endatix-api/public/forms/form-access-token.client";
import { ensureRuntimeFormAccessJwt } from "../form-access-jwt-orchestrator";
import { FormRuntimeProvider, useFormRuntime } from "../form-runtime.context";

vi.mock("@/lib/endatix-api/public/forms/form-access-token.client", () => ({
  createFormAccessToken: vi.fn(),
}));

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

  it("does not reuse form access asked for before the first save", async () => {
    // Arrange
    const minted = (token: string) =>
      ({ success: true, data: { token, expiresAtUtc: "2030-01-01T00:00:00Z" } }) as const;
    const beforeSave = Promise.withResolvers<ReturnType<typeof minted>>();
    vi.mocked(createFormAccessToken)
      .mockReturnValueOnce(beforeSave.promise)
      .mockResolvedValueOnce(minted("after"));
    const { stateRef, updateState } = renderRuntime();
    updateState({ formAccessJwt: undefined, formAccessJwtExpiresAtUtc: undefined });
    const early = ensureRuntimeFormAccessJwt(stateRef.current);

    // Act
    updateState({ submissionId: "7" });
    beforeSave.resolve(minted("before"));
    await early;

    // Assert
    expect(await ensureRuntimeFormAccessJwt(stateRef.current)).toBe("after");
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
