import { render } from "@testing-library/react";
import type { Submission } from "@/lib/endatix-api";
import { Result } from "@/lib/result";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicEditSubmission } from "../public-edit-submission";

type OnSave = (jsonData: Record<string, unknown>) => Promise<void>;

const { editAction, toastSuccess, toastError, captured } = vi.hoisted(() => ({
  editAction: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  captured: { onSave: undefined as OnSave | undefined },
}));

vi.mock("@/components/ui/toast", () => ({
  toast: { success: toastSuccess, error: toastError },
}));

vi.mock(
  "@/features/public-submissions/edit/edit-submission-by-access-token.action",
  () => ({ editSubmissionByAccessTokenAction: editAction }),
);

vi.mock("@/lib/form-runtime/form-runtime.context", () => ({
  useFormRuntime: () => ({
    updateState: vi.fn(),
    stateRef: { current: {} },
  }),
}));

vi.mock("../use-public-edit-token-expiry", () => ({
  usePublicEditTokenExpiry: () => null,
}));

vi.mock("../edit-submission-core", () => ({
  EditSubmissionCore: (props: { onSave: OnSave }) => {
    captured.onSave = props.onSave;
    return null;
  },
}));

const FORM_ID = "1234567890";
const TOKEN = "submission-1.1893456000.s.stamp~sig";
const submission = { id: "submission-1", formId: FORM_ID } as Submission;

function renderAndGetOnSave(): OnSave {
  render(
    <PublicEditSubmission
      submission={submission}
      formId={FORM_ID}
      token={TOKEN}
    />,
  );
  if (!captured.onSave) {
    throw new Error("EditSubmissionCore was not rendered");
  }
  return captured.onSave;
}

describe("PublicEditSubmission onSave", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    captured.onSave = undefined;
  });

  it("saves with the link token and confirms", async () => {
    editAction.mockResolvedValue(
      Result.success({ submissionId: "submission-1" }),
    );
    const onSave = renderAndGetOnSave();

    await onSave({ question1: "edited" });

    expect(editAction).toHaveBeenCalledWith(FORM_ID, TOKEN, {
      jsonData: JSON.stringify({ question1: "edited" }),
    });
    expect(toastSuccess).toHaveBeenCalledWith("Changes saved");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("shows the result's message and rejects so the dialog stays open", async () => {
    const message = "Your access link has expired. Please request a new one.";
    editAction.mockResolvedValue(Result.error(message));
    const onSave = renderAndGetOnSave();

    await expect(onSave({})).rejects.toThrow(message);

    expect(toastError).toHaveBeenCalledWith(message);
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("shows the generic failure and rejects when the action throws", async () => {
    editAction.mockRejectedValue(new Error("network down"));
    const onSave = renderAndGetOnSave();

    await expect(onSave({})).rejects.toThrow("Failed to save changes");

    expect(toastError).toHaveBeenCalledWith("Failed to save changes");
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
