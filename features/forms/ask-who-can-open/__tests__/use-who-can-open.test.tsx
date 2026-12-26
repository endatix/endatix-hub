import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { openTo } from "../../publish-form/ui/__tests__/publish-dialog.harness";
import { saveFormAccessAction } from "../save-form-access.action";
import { useFormAccess } from "../use-form-access";
import { useWhoCanOpen } from "../use-who-can-open";
import type { SaveAccessReply } from "../who-can-open";

vi.mock("../../publish-form/publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));
vi.mock("../save-form-access.action", () => ({
  saveFormAccessAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({ toast: { error: vi.fn() } }));

const onAccess = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", async () => Response.json(openTo({})));
});

it.each<[string, SaveAccessReply, string]>([
  ["a refusal", { kind: "refused", message: "No." }, "No."],
  [
    "a lost answer",
    { kind: "unreachable" },
    "The server could not be reached, so your choice may or may not be saved.",
  ],
])(
  "says %s in a message while the dialog is closing",
  async (_, reply, description) => {
    // Arrange
    let answer = () => {};
    vi.mocked(saveFormAccessAction).mockReturnValue(
      new Promise((resolve) => {
        answer = () => resolve(reply);
      }),
    );
    const isShown = { current: true };
    const { result } = renderHook(() =>
      useWhoCanOpen({
        formId: "42",
        isLive: true,
        isFirst: true,
        canAsk: true,
        isShown,
        access: useFormAccess("42", onAccess),
      }),
    );
    await waitFor(() => expect(result.current.isAsking).toBe(true));
    act(() => void result.current.save({ isPublic: true }));

    // Act
    // Closed, but its content stays for the exit animation.
    isShown.current = false;
    await act(async () => answer());

    // Assert
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ description }),
      ),
    );
    expect(result.current.problem).toBeUndefined();
  },
);
