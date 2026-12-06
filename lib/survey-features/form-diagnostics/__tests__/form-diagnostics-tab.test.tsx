import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { formatBytes } from "@/lib/utils/formatters";
import { getUtf8ByteLength } from "@/lib/utils/string-utils";
import { bindDefinitionSource, definitionSource } from "../../survey-design/definition-source";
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

it("measures the new definition again when the Hub loads a new one while the tab is open", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  const first = questions(1);
  creator.JSON = first;
  bindDefinitionSource(creator, first);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  const before = screen.getByText(/ definition · 1 question$/).textContent;

  // Act
  const next = questions(3);
  creator.JSON = next;
  act(() => {
    bindDefinitionSource(creator, next);
    plugin.update();
  });

  // Assert
  const after = screen.getByText(/ definition · 3 questions$/).textContent!;
  expect(after.split(" definition")[0]).not.toBe(before!.split(" definition")[0]);
  expect(after).toBe(`${formatBytes(getUtf8ByteLength(JSON.stringify(next)))} definition · 3 questions`);
});

it("measures the canvas again when a new survey is analyzed with the same definition source", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  const first = questions(1);
  creator.JSON = first;
  bindDefinitionSource(creator, first);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);

  // Act
  creator.JSON = questions(3);
  act(() => plugin.update());

  // Assert
  const { source } = definitionSource(creator)!.projectedSource();
  expect(screen.getByText(`${formatBytes(getUtf8ByteLength(JSON.stringify(source)))} definition · 3 questions`)).toBeTruthy();
});
