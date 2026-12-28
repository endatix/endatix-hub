import { fireEvent, render, screen } from "@testing-library/react";
import { useContext } from "react";
import { expect, it, vi } from "vitest";
import { DraftChecks } from "@/lib/survey-features/form-diagnostics/ui/draft-checks.context";
import { checkDraftAction } from "../check-draft.action";
import { FormDraftChecks } from "../draft-checks-provider";

vi.mock("../check-draft.action", () => ({ checkDraftAction: vi.fn() }));

function Port() {
  const check = useContext(DraftChecks);
  return check ? (
    <button onClick={() => void check()}>Check</button>
  ) : (
    <p>no checks</p>
  );
}
const checksOf = (scope: string, allowed?: boolean) => (
  <FormDraftChecks formId="42" scope={scope} allowed={allowed}>
    <Port />
  </FormDraftChecks>
);

it("gives Diagnostics the draft checks only when the user can edit the form", () => {
  // Act
  const { rerender } = render(checksOf("first", true));
  expect(screen.getByText("Check")).toBeTruthy();
  rerender(checksOf("first"));

  // Assert
  expect(screen.getByText("no checks")).toBeTruthy();
});

it("keeps the account that opened the form when the page is read again for another", () => {
  // Arrange
  const { rerender } = render(checksOf("first", true));
  rerender(checksOf("second", true));

  // Act
  fireEvent.click(screen.getByText("Check"));

  // Assert
  expect(checkDraftAction).toHaveBeenCalledExactlyOnceWith({
    formId: "42",
    scope: "first",
  });
});
