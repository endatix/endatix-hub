import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { JsonChangeLines } from "../json-change-lines";

it("says why there is no comparison, also when little changed in a long survey", async () => {
  // Arrange
  const draft = { version: "8" };
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({ draft, changes: null }),
  );

  // Act
  render(
    <JsonChangeLines
      owner={{ formId: "42", scope: "designer" }}
      draft={draft}
    />,
  );

  // Assert
  expect(
    await screen.findByText(
      "The JSON is too long, or too much changed, to compare it by line.",
    ),
  ).toBeTruthy();
});
