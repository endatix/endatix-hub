import { render, screen } from "@testing-library/react";
import { useContext } from "react";
import { expect, it, vi } from "vitest";
import { DraftChecks } from "@/lib/survey-features/form-diagnostics/ui/draft-checks.context";
import { FormDraftChecks } from "../draft-checks-provider";

vi.mock("../check-draft.action", () => ({ checkDraftAction: vi.fn() }));

function Port() {
  return <p>{useContext(DraftChecks) ? "checks" : "no checks"}</p>;
}

it("gives Diagnostics the draft checks only when the user can edit the form", () => {
  // Act
  const { rerender } = render(
    <FormDraftChecks formId="42" allowed>
      <Port />
    </FormDraftChecks>,
  );
  expect(screen.getByText("checks")).toBeTruthy();
  rerender(
    <FormDraftChecks formId="42">
      <Port />
    </FormDraftChecks>,
  );

  // Assert
  expect(screen.getByText("no checks")).toBeTruthy();
});
