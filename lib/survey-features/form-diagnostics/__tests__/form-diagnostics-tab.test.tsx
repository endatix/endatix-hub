import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { formatBytes } from "@/lib/utils/formatters";
import { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { FormDiagnosticsView } from "../ui/form-diagnostics-tab";

const questions = (count: number) => ({ elements: Array.from({ length: count }, (_, i) => ({ type: "text", name: `q${i + 1}` })) });

function checkValue(label: string) {
  const row = screen.getByText(label, { selector: "dt" }).parentElement!;
  return within(row).getByText(/ on /, { selector: "dd" }).textContent;
}

it("shows the new size and question count when a new survey is analyzed while the tab is open", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  creator.JSON = questions(1);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  expect(screen.getByText(`${formatBytes(plugin.stats.uncompressedSize)} definition · 1 question`)).toBeTruthy();

  // Act
  creator.JSON = questions(3);
  act(() => plugin.update());

  // Assert
  expect(screen.getByText(`${formatBytes(plugin.stats.uncompressedSize)} definition · 3 questions`)).toBeTruthy();
  fireEvent.click(screen.getByText("All checks and settings"));
  expect(checkValue("Questions")).toContain("3 on 1 pages");
});
