import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useState } from "react";
import { expect, it } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { DesignerRuntimeProvider, type DesignerRuntimeState } from "@/lib/designer-runtime";
import { formatBytes } from "@/lib/utils/formatters";
import { getUtf8ByteLength } from "@/lib/utils/string-utils";
import { bindDefinitionSource, definitionSource } from "../../survey-design/definition-source";
import { getFormDiagnosticsPlugin } from "../form-diagnostics-context";
import { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { useFormDiagnostics } from "../use-form-diagnostics.hook";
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
  act(() => {
    creator.JSON = next;
    plugin.update();
    bindDefinitionSource(creator, next);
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

it("lists the new survey's file questions when a new survey is analyzed while the tab is open", () => {
  // Arrange
  const files = (...names: string[]) => ({ pages: [{ name: "p1", elements: names.map(name => ({ type: "file", name })) }] });
  const creator = new SurveyCreatorModel();
  creator.JSON = files("f1");
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  fireEvent.click(screen.getByRole("button", { name: "Review details" }));
  expect(screen.getByText("p1 › f1 · stores files in the submission")).toBeTruthy();

  // Act
  creator.JSON = files("f1", "f2");
  act(() => plugin.update());

  // Assert
  expect(screen.getByText("p1 › f2 · stores files in the submission")).toBeTruthy();
});

it("counts the new survey's pages when a new survey is analyzed while the tab is open", () => {
  // Arrange
  const pages = (count: number) => ({ pages: Array.from({ length: count }, (_, i) => ({ name: `p${i + 1}`, elements: [{ type: "text", name: `q${i + 1}` }] })) });
  const creator = new SurveyCreatorModel();
  creator.JSON = pages(1);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  fireEvent.click(screen.getByText("All checks and settings"));

  // Act
  creator.JSON = pages(2);
  act(() => plugin.update());

  // Assert
  expect(checkValue("Questions")).toBe("2 on 2 pagesOK");
});

function settingValue(label: string) {
  const row = screen.getByText(label, { selector: "dt" }).parentElement!;
  return row.querySelector("dd")!.firstChild!.textContent;
}

it("shows the new form access when the designer sets it while the tab is open", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  creator.JSON = questions(1);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  fireEvent.click(screen.getByText("All checks and settings"));
  expect(settingValue("Form access")).toBe("Not available");

  // Act
  act(() => { plugin.isPublic = true; });

  // Assert
  expect(settingValue("Form access")).toBe("Public");
});

it("shows the new reCAPTCHA setting when it changes while the tab is open", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  creator.JSON = questions(1);
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  fireEvent.click(screen.getByText("All checks and settings"));
  expect(settingValue("reCAPTCHA")).toBe("Disabled");

  // Act
  act(() => { plugin.requiresReCaptcha = true; });

  // Assert
  expect(settingValue("reCAPTCHA")).toBe("Enabled");
});

it("offers the choice-list copy when the designer sets the form id while the tab is open", () => {
  // Arrange
  const choices = Array.from({ length: 12 }, (_, i) => `Choice ${i + 1}`);
  const creator = new SurveyCreatorModel();
  creator.JSON = { elements: [{ type: "dropdown", name: "d1", choices }] };
  const plugin = new FormDiagnosticsPlugin(creator);
  render(<FormDiagnosticsView model={plugin} />);
  expect(screen.queryByText("Optional: create a copy with data lists")).toBeNull();

  // Act
  act(() => { plugin.formId = "form-1"; });

  // Assert
  expect(screen.getByText("Optional: create a copy with data lists")).toBeTruthy();
});

function DesignerDiagnostics({ creator }: Readonly<{ creator: SurveyCreatorModel }>) {
  const { bindToCreator } = useFormDiagnostics(creator);
  const [plugin, setPlugin] = useState<FormDiagnosticsPlugin>();
  useEffect(() => {
    const unbind = bindToCreator(creator);
    setPlugin(getFormDiagnosticsPlugin(creator));
    return unbind;
  }, [creator, bindToCreator]);
  return plugin ? <FormDiagnosticsView model={plugin} /> : null;
}

it("shows the form's current access after the design page props refresh while the tab is open", async () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  creator.JSON = questions(1);
  const page = (state: DesignerRuntimeState) => (
    <DesignerRuntimeProvider initialState={state}>
      <DesignerDiagnostics creator={creator} />
    </DesignerRuntimeProvider>
  );
  const { rerender } = render(page({ formId: "form-1", formName: "Games", isPublic: false }));
  fireEvent.click(screen.getByText("All checks and settings"));
  expect(settingValue("Form access")).toBe("Private");

  // Act
  rerender(page({ formId: "form-1", formName: "Renamed", isPublic: true }));

  // Assert
  await waitFor(() => expect(settingValue("Form access")).toBe("Public"));
});

it("names the data-lists copy after the new form name when the design page props refresh", async () => {
  // Arrange
  const choices = Array.from({ length: 12 }, (_, i) => `Choice ${i + 1}`);
  const creator = new SurveyCreatorModel();
  creator.JSON = { elements: [{ type: "dropdown", name: "d1", choices }] };
  const page = (formName: string) => (
    <DesignerRuntimeProvider initialState={{ formId: "form-1", formName, canConvertImages: true, canCreateListCopy: true }}>
      <DesignerDiagnostics creator={creator} />
    </DesignerRuntimeProvider>
  );
  const { rerender } = render(page("Games"));
  fireEvent.click(screen.getByText("All checks and settings"));
  fireEvent.click(screen.getByRole("button", { name: "Review choice lists" }));
  fireEvent.click(screen.getByRole("button", { name: /convert with confirmation/i }));
  expect(screen.getByText("Games - Data Lists")).toBeTruthy();

  // Act
  rerender(page("Renamed"));

  // Assert
  await waitFor(() => expect(screen.getByText("Renamed - Data Lists")).toBeTruthy());
});
