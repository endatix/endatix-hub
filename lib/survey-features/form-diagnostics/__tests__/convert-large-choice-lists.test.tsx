import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { ConvertLargeChoiceLists } from "../ui/convert-large-choice-lists";
import { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";

vi.mock("@/features/data-lists/search-data-lists-for-picker", () => ({
  searchDataListNamesForPicker: vi.fn(() =>
    Promise.reject(new Error("Network error")),
  ),
}));

vi.mock(
  "@/features/data-lists/convert-inline-choices/convert-choices-to-data-list.action",
  () => ({ convertChoicesToDataListAction: vi.fn() }),
);

vi.mock("@/features/forms/application/actions/create-form.action", () => ({
  createFormAction: vi.fn(),
}));

const surveyWithLargeDropdown = {
  pages: [
    {
      name: "page1",
      elements: [
        {
          type: "dropdown",
          name: "country",
          choices: Array.from({ length: 12 }, (_, i) => `Choice ${i + 1}`),
        },
      ],
    },
  ],
};

function pluginFor(survey: object): FormDiagnosticsPlugin {
  return {
    creator: { text: JSON.stringify(survey) },
    availableDataListNames: [],
    formName: "Survey",
    registerPropertyChangedHandlers: () => {},
    unregisterPropertyChangedHandlers: () => {},
  } as unknown as FormDiagnosticsPlugin;
}

describe("ConvertLargeChoiceLists", () => {
  it("shows the error when the conversion run fails", async () => {
    render(
      <ConvertLargeChoiceLists model={pluginFor(surveyWithLargeDropdown)} />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /convert with confirmation/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Start conversion" }));

    expect(await screen.findByText("Network error")).toBeTruthy();
  });
});

describe("ConvertLargeChoiceLists copy name", () => {
  it("names the copy after the new form name when it changes while the dialog is open", () => {
    // Arrange
    const creator = new SurveyCreatorModel();
    creator.JSON = surveyWithLargeDropdown;
    const plugin = new FormDiagnosticsPlugin(creator);
    plugin.formName = "Games";
    render(<ConvertLargeChoiceLists model={plugin} />);
    fireEvent.click(screen.getByRole("button", { name: /convert with confirmation/i }));
    expect(screen.getByText("Games - Data Lists")).toBeTruthy();

    // Act
    act(() => { plugin.formName = "Renamed"; });

    // Assert
    expect(screen.getByText("Renamed - Data Lists")).toBeTruthy();
  });
});
