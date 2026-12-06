import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { FormDiagnosticsView } from "../ui/form-diagnostics-tab";

const questions = (count: number) => ({ elements: Array.from({ length: count }, (_, i) => ({ type: "text", name: `q${i + 1}` })) });

it("shows the new size and question count when the plugin sets new stats", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  creator.JSON = questions(1);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  const summary = () => screen.getByText(/definition ·/).textContent ?? "";
  const size = () => summary().split(" definition")[0];
  const sizeBefore = size();
  expect(summary()).toContain("1 question");

  // Act
  creator.JSON = questions(3);
  act(() => plugin.updateStats());

  // Assert
  expect(summary()).toContain("3 questions");
  expect(size()).not.toBe(sizeBefore);
  fireEvent.click(screen.getByText("All checks and settings"));
  expect(screen.getByText("Questions").nextElementSibling?.textContent).toContain("3 on 1 pages");
});
