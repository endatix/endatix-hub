import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useImperativeHandle } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import {
  DesignerRuntimeProvider,
  useOptionalDesignerRuntime,
} from "@/lib/designer-runtime";
import { Result } from "@/lib/result";
import { lastEditor } from "../../edit-draft/draft-editor";
import { ownerHeaders } from "../../edit-draft/owner-headers";
import { rememberDraft } from "../../edit-draft/newest-draft";
import { earlierSave } from "../../edit-draft/open-autosave";
import { readDraftAction } from "../../edit-draft/read-draft.action";
import { SENT_WITHIN_MS } from "../../edit-draft/time-limits";
import type { FormDesignerWrapperProps } from "../../ui/designer/form-designer-wrapper";
import { SharedDesigner } from "../shared-designer";

vi.mock("@/components/ui/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("../../edit-draft/read-draft.action", () => ({
  readDraftAction: vi.fn(),
}));
vi.mock("../../edit-draft/open-autosave", () => ({ earlierSave: vi.fn() }));
const publishing = vi.hoisted(() => ({ isRunning: false }));
vi.mock("../../ui/designer/form-designer-wrapper", () => ({
  default: function Designer({
    draft,
    canEdit,
    publishingRef,
    awaitsFirstPublish,
    isPublic,
    onAccess,
  }: FormDesignerWrapperProps) {
    useImperativeHandle(publishingRef, () => publishing.isRunning);
    const runtime = useOptionalDesignerRuntime();
    return (
      <>
        <p data-testid="designer">
          {canEdit ? "editable" : "read-only"} {draft.version}
        </p>
        <p data-testid="image-actions">
          {String(runtime?.canConvertImages)}{" "}
          {String(runtime?.canCreateListCopy)}
        </p>
        <p data-testid="first-publish">{String(awaitsFirstPublish)}</p>
        <p data-testid="access">{isPublic ? "public" : "private"}</p>
        <button type="button" onClick={() => onAccess?.(true)}>
          Make public
        </button>
        <input aria-label="Title" />
      </>
    );
  },
}));

const ME = "1";
const ADA = { kind: "user", userId: "7" };
const NOW = Date.parse("2026-12-23T10:00:00Z");
const draftBy = (
  by: { kind: string; userId?: string },
  version: string,
  age = 0,
): FormDraft => ({
  version,
  contentHash: version,
  jsonData: "{}",
  recordsSinceSnapshot: 0,
  hasUnpublishedChanges: true,
  lastModifiedAt: new Date(NOW - age).toISOString(),
  lastModifiedBy: by,
  lastModifiedByName: by === ADA ? "Ada Lovelace" : "Me",
});
const mine = (version: string) =>
  draftBy({ kind: "user", userId: ME }, version);
const idle = 3 * 60_000;

const answers = vi.fn<typeof fetch>();
/** What the server has now, for both reads. */
function serverHas(draft: FormDraft) {
  answers.mockImplementation(async () => Response.json(lastEditor(draft, NOW)));
  vi.mocked(readDraftAction).mockResolvedValue(Result.success(draft));
}
let scopes = 0;
let scope = "";
async function open(
  page: FormDraft,
  canEdit = true,
  awaitsFirstPublish = false,
) {
  render(
    <DesignerRuntimeProvider
      initialState={{ canConvertImages: canEdit, canCreateListCopy: canEdit }}
    >
      <SharedDesigner
        formId="42"
        scope={scope}
        formName="Survey"
        draft={page}
        editor={lastEditor(page, NOW)}
        myUserId={ME}
        canEdit={canEdit}
        canPublish
        mayKeepCopies={false}
        awaitsFirstPublish={awaitsFirstPublish}
      />
    </DesignerRuntimeProvider>,
  );
  const first = designer();
  await act(async () => {});
  return first;
}
const designer = () => screen.getByTestId("designer").textContent;
const notice = () => screen.getByRole("status").textContent;
const takeOverButton = () =>
  screen.queryByRole("button", { name: "Take over" });
const nextCheck = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(20_000);
  });
const takeOver = () =>
  act(async () => {
    fireEvent.click(takeOverButton()!);
  });

describe("SharedDesigner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    publishing.isRunning = false;
    scope = `shared-${++scopes}`;
    vi.stubGlobal("fetch", answers);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens read-only and names who is editing", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));

    // Act
    const first = await open(draftBy(ADA, "8"));

    // Assert
    expect(first).toBe("read-only 8");
    expect(designer()).toBe("read-only 8");
    expect(notice()).toContain("Ada Lovelace is editing.");
    expect(takeOverButton()).not.toBeNull();
  });

  it("opens for editing after the author's own save, or an old one", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8", idle));

    // Act
    const first = await open(draftBy(ADA, "8", idle));

    // Assert
    expect(first).toBe("editable 8");
    expect(notice()).toBe("");
    expect(takeOverButton()).toBeNull();
  });

  it("does not take a page from before the author's own save as news", async () => {
    // Arrange
    rememberDraft(scope, mine("9"));
    serverHas(mine("9"));

    // Act
    const first = await open(draftBy(ADA, "8"));

    // Assert
    expect(first).toBe("editable 8");
  });

  it("does not say again that the form can be edited after someone else stops", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    await takeOver();
    serverHas(draftBy(ADA, "11"));
    await nextCheck();
    expect(notice()).toContain("Ada Lovelace is editing.");

    // Act
    serverHas(draftBy(ADA, "11", idle));
    await nextCheck();

    // Assert
    expect(notice()).toBe("");
  });

  it("takes over from the newest draft and keeps the focus in the designer", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    serverHas(draftBy(ADA, "11"));
    takeOverButton()!.focus();

    // Act
    await takeOver();
    await nextCheck();

    // Assert
    expect(designer()).toBe("editable 11");
    expect(notice()).toBe("You can edit this form now.");
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Form designer" }),
    );
  });

  it.each([
    ["nobody edits", idle],
    ["they still edit", 0],
  ])(
    "opens once when a check from before Take over answers late: %s",
    async (_, age) => {
      // Arrange
      serverHas(draftBy(ADA, "8"));
      await open(draftBy(ADA, "8"));
      let answerCheck = (_response: Response) => {};
      answers.mockReturnValueOnce(
        new Promise((resolve) => {
          answerCheck = resolve;
        }),
      );
      await nextCheck();
      vi.mocked(readDraftAction)
        .mockResolvedValueOnce(Result.success(draftBy(ADA, "11")))
        .mockResolvedValue(Result.success(draftBy(ADA, "12")));

      // Act: the answer comes after the read, before React renders the editable designer.
      await act(async () => {
        fireEvent.click(takeOverButton()!);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        answerCheck(Response.json(lastEditor(draftBy(ADA, "11", age), NOW)));
        for (let i = 0; i < 10; i++) await Promise.resolve();
      });

      // Assert
      expect(readDraftAction).toHaveBeenCalledOnce();
      expect(designer()).toBe("editable 11");
      expect(notice()).toBe("You can edit this form now.");
    },
  );

  it("keeps the access chosen in the Publish dialog after Take over", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    fireEvent.click(screen.getByRole("button", { name: "Make public" }));

    // Act
    await takeOver();

    // Assert
    expect(designer()).toBe("editable 8");
    expect(screen.getByTestId("access").textContent).toBe("public");
  });

  it("offers no image conversion or list copy until the author can edit", async () => {
    // Arrange
    const imageActions = () => screen.getByTestId("image-actions").textContent;
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    const watching = imageActions();

    // Act
    await takeOver();

    // Assert
    expect(watching).toBe("false false");
    expect(imageActions()).toBe("true true");
  });

  it("stays read-only and says why when the newest draft cannot be read", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    vi.mocked(readDraftAction).mockRejectedValue(new Error("offline"));

    // Act
    await takeOver();

    // Assert
    expect(designer()).toBe("read-only 8");
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Could not read the saved draft. Try again.",
    );
  });

  it("opens the newest draft for editing once they stopped", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    serverHas(draftBy(ADA, "12", idle));

    // Act
    await nextCheck();

    // Assert
    expect(designer()).toBe("editable 12");
    expect(notice()).toBe("You can edit this form now.");
  });

  it("stays editable after Take over while they go on, and says so", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    await takeOver();
    serverHas(draftBy(ADA, "9"));

    // Act
    await nextCheck();
    const during = notice();
    serverHas(draftBy(ADA, "9", idle));
    await nextCheck();

    // Assert
    expect(during).toContain("Ada Lovelace is editing. If you both change");
    expect(designer()).toBe("editable 8");
    expect(takeOverButton()).toBeNull();
    expect(notice()).not.toContain("Ada");
  });

  it("never turns read-only once it can be edited, and names who starts to edit", async () => {
    // Arrange
    serverHas(mine("8"));
    await open(mine("8"));
    screen.getByRole("textbox", { name: "Title" }).focus();
    serverHas(draftBy(ADA, "9"));

    // Act
    await nextCheck();

    // Assert
    expect(designer()).toBe("editable 8");
    expect(notice()).toContain("Ada Lovelace is editing.");
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Title" }),
    );
  });

  it("checks at once, for a page that the browser kept", async () => {
    // Arrange
    serverHas(draftBy(ADA, "9"));

    // Act
    await open(mine("8"));

    // Assert
    expect(answers).toHaveBeenCalledExactlyOnceWith(
      "/api/hub/v0/forms/42/draft-editor",
      { headers: ownerHeaders({ formId: "42", scope }) },
    );
    expect(notice()).toContain("Ada Lovelace is editing.");
  });

  it("does not hide how the author's own publication ends", async () => {
    // Arrange
    publishing.isRunning = true;
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));

    // Act
    await takeOver();
    serverHas(draftBy(ADA, "8", idle));
    await nextCheck();

    // Assert
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Wait until the publication has ended.",
    );
    expect(designer()).toBe("read-only 8");
    expect(notice()).toContain("Nobody else is editing now.");
    expect(takeOverButton()).not.toBeNull();
  });

  it("drops the name also when the newest draft cannot be read, and tries again", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    serverHas(draftBy(ADA, "8", idle));
    vi.mocked(readDraftAction).mockResolvedValueOnce(Result.error("offline"));

    // Act
    await nextCheck();
    const failed = [designer(), notice()];
    await nextCheck();

    // Assert
    expect(failed[0]).toBe("read-only 8");
    expect(failed[1]).toContain("Nobody else is editing now.");
    expect(designer()).toBe("editable 8");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ["opens once", () => Result.success(draftBy(ADA, "9")), "editable 9", 0],
    [
      "says why not",
      () => Result.error<FormDraft>("offline"),
      "read-only 8",
      1,
    ],
  ])(
    "lets Take over join a read that already runs: %s",
    async (_, answer, expected, toasts) => {
      // Arrange
      serverHas(draftBy(ADA, "8"));
      await open(draftBy(ADA, "8"));
      serverHas(draftBy(ADA, "9", idle));
      let finish = () => {};
      vi.mocked(readDraftAction).mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(answer());
          }),
      );
      await nextCheck();

      // Act
      await takeOver();
      const pending = screen.getByRole("button", { name: "Taking over…" });
      const isDisabled = pending.getAttribute("aria-disabled");
      fireEvent.click(pending);
      await act(async () => finish());

      // Assert
      expect(isDisabled).toBe("true");
      expect(readDraftAction).toHaveBeenCalledOnce();
      expect(designer()).toBe(expected);
      expect(toast.error).toHaveBeenCalledTimes(toasts);
    },
  );

  it("keeps what it knows when a check fails, and reads nothing in a hidden tab", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    answers.mockResolvedValue(new Response(null, { status: 500 }));

    // Act
    await nextCheck();
    const reads = answers.mock.calls.length;
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await nextCheck();

    // Assert
    expect(notice()).toContain("Ada Lovelace is editing.");
    expect(answers).toHaveBeenCalledTimes(reads);
  });

  it("asks nothing for someone who may only look", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));

    // Act
    await open(draftBy(ADA, "8"), false);

    // Assert
    expect(designer()).toBe("read-only 8");
    expect(notice()).toBe("");
    expect(answers).not.toHaveBeenCalled();
  });

  it("opens for editing when this tab still holds the author's unsaved changes", async () => {
    // Arrange
    vi.mocked(earlierSave).mockReturnValueOnce({} as never);
    serverHas(draftBy(ADA, "8"));

    // Act
    const first = await open(draftBy(ADA, "8"));
    const named = notice();
    await nextCheck();

    // Assert
    expect(first).toBe("editable 8");
    expect(named).toContain("Ada Lovelace is editing.");
    expect(notice()).toContain("Ada Lovelace is editing.");
    expect(takeOverButton()).toBeNull();
  });

  it("reads once and says why once for two clicks before the button changes", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    vi.mocked(readDraftAction).mockResolvedValue(Result.error("offline"));

    // Act
    await act(async () => {
      const button = takeOverButton()!;
      button.click();
      button.click();
    });

    // Assert
    expect(readDraftAction).toHaveBeenCalledOnce();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("offline");
  });

  it("lets the author try again when the newest draft never arrives", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"));
    vi.mocked(readDraftAction).mockReturnValueOnce(new Promise(() => {}));
    await takeOver();

    // Act
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SENT_WITHIN_MS);
    });
    const message = vi.mocked(toast.error).mock.calls[0]?.[0];
    await takeOver();

    // Assert
    expect(message).toBe("Could not read the saved draft. Try again.");
    expect(designer()).toBe("editable 8");
  });

  it("checks again after a check that never answers", async () => {
    // Arrange
    serverHas(mine("8"));
    await open(mine("8"));
    answers.mockReturnValueOnce(new Promise(() => {}));
    await nextCheck();
    serverHas(draftBy(ADA, "9"));

    // Act
    await nextCheck();

    // Assert
    expect(notice()).toContain("Ada Lovelace is editing.");
  });

  it("does not call a publish a first one when someone published while it was read-only", async () => {
    // Arrange
    serverHas(draftBy(ADA, "8"));
    await open(draftBy(ADA, "8"), true, true);
    serverHas({ ...draftBy(ADA, "9"), activeNumber: 1 });

    // Act
    await takeOver();

    // Assert
    expect(screen.getByTestId("first-publish").textContent).toBe("false");
  });
});
