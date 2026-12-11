import {
  EDIT_LINK_EXPIRED_MESSAGE,
  EDIT_LINK_SAVE_FAILED_MESSAGE,
  editLinkSaveErrorMessage,
} from "@/features/public-submissions/edit/edit-link-save-error";
import { ERROR_CODE } from "@/lib/endatix-api";
import { describe, expect, it } from "vitest";

describe("editLinkSaveErrorMessage", () => {
  it.each([
    ERROR_CODE.TOKEN_EXPIRED,
    ERROR_CODE.INVALID_ACCESS_TOKEN,
    ERROR_CODE.INVALID_TOKEN,
    ERROR_CODE.TOKEN_REVOKED,
  ])("asks for a new link when the token is refused (%s)", (code) => {
    expect(
      editLinkSaveErrorMessage({ message: "Refused", errorCode: code }),
    ).toBe(EDIT_LINK_EXPIRED_MESSAGE);
  });

  it("asks for a new link when the message says the token expired", () => {
    expect(editLinkSaveErrorMessage({ message: "Token has Expired" })).toBe(
      EDIT_LINK_EXPIRED_MESSAGE,
    );
  });

  it("shows the generic failure for any other error", () => {
    expect(
      editLinkSaveErrorMessage({
        message: "Server error",
        errorCode: ERROR_CODE.SERVER_ERROR,
      }),
    ).toBe(EDIT_LINK_SAVE_FAILED_MESSAGE);
  });
});
