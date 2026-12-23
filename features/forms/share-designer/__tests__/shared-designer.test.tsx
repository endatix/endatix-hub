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
import { useFormAssistant } from "@/features/forms/use-cases/design-form/form-assistant.context";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import { Result } from "@/lib/result";
import { lastEditor } from "../../edit-draft/draft-editor";
import { rememberDraft } from "../../edit-draft/newest-draft";
import { readDraftAction } from "../../edit-draft/read-draft.action";
import type { FormDesignerWrapperProps } from "../../ui/designer/form-designer-wrapper";
import { SharedDesigner } from "../shared-designer";

vi.mock("@/components/ui/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("../../edit-draft/read-draft.action", () => ({
  readDraftAction: vi.fn(),
}));
vi.mock(
  "@/features/forms/use-cases/design-form/form-assistant.context",
  () => ({ useFormAssistant: vi.fn() }),
);
const work = vi.hoisted(() => ({ isLeft: false }));
vi.mock("../../ui/designer/form-designer-wrapper", () => ({
  default: function Designer({
    draft,
    canEdit,
    hasWork,
  }: FormDesignerWrapperProps) {
    useImperativeHandle(hasWork, () => () => work.isLeft);
    return (
      <>
        <p data-testid="designer">
          {canEdit ? "editable" : "read-only"} {draft.version}
        </p>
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
async function open(page: FormDraft, canEdit = true) {
  render(
    <SharedDesigner
      formId="42"
      scope={scope}
      formName="Survey"
      draft={page}
      editor={lastEditor(page, NOW)}
      myUserId={ME}
      canEdit={canEdit}
      canPublish
    />,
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
    work.isLeft = false;
    scope = `shared-${++scopes}`;
    vi.stubGlobal("fetch", answers);
    vi.mocked(useFormAssistant).mockReturnValue({} as never);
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
    expect(notice()).toBe("");
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Form designer" }),
    );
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
    expect(notice()).toBe("");
  });

  it("turns read-only on the newest draft when someone else starts to save", async () => {
    // Arrange
    serverHas(mine("8"));
    await open(mine("8"));
    serverHas(draftBy(ADA, "9"));

    // Act
    await nextCheck();

    // Assert
    expect(designer()).toBe("read-only 9");
    expect(notice()).toContain("Ada Lovelace is editing.");
  });

  it.each([
    [
      "an edit is not saved",
      () => {
        work.isLeft = true;
      },
    ],
    [
      "a text field is in use",
      () => screen.getByRole("textbox", { name: "Title" }).focus(),
    ],
    [
      "a dialog asks something",
      () => {
        const dialog = document.createElement("div");
        dialog.setAttribute("role", "dialog");
        document.querySelector("section")!.append(dialog);
      },
    ],
  ])("stays editable while %s, and still names them", async (_, start) => {
    // Arrange
    serverHas(mine("8"));
    await open(mine("8"));
    act(start);
    serverHas(draftBy(ADA, "9"));

    // Act
    await nextCheck();

    // Assert
    expect(designer()).toBe("editable 8");
    expect(notice()).toContain("Ada Lovelace is editing.");
    expect(takeOverButton()).toBeNull();
  });

  it("stays editable while the assistant writes its answer", async () => {
    // Arrange
    vi.mocked(useFormAssistant).mockReturnValue({
      chatContext: { isResponsePending: true },
    } as never);
    serverHas(mine("8"));
    await open(mine("8"));
    serverHas(draftBy(ADA, "9"));

    // Act
    await nextCheck();

    // Assert
    expect(designer()).toBe("editable 8");
  });

  it("stays editable when an edit was made while the newest draft was read", async () => {
    // Arrange
    serverHas(mine("8"));
    await open(mine("8"));
    serverHas(draftBy(ADA, "9"));
    vi.mocked(readDraftAction).mockImplementation(async () => {
      work.isLeft = true;
      return Result.success(draftBy(ADA, "9"));
    });

    // Act
    await nextCheck();

    // Assert
    expect(designer()).toBe("editable 8");
  });

  it("drops the notice when they stopped while the author kept editing", async () => {
    // Arrange
    serverHas(mine("8"));
    await open(mine("8"));
    work.isLeft = true;
    serverHas(draftBy(ADA, "9"));
    await nextCheck();
    serverHas(draftBy(ADA, "9", idle));

    // Act
    await nextCheck();

    // Assert
    expect(notice()).toBe("");
    expect(designer()).toBe("editable 8");
  });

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
});
