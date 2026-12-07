import { Model, PanelModel } from "survey-core";
import { PropertyGridModel } from "survey-creator-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  CARRY_FORWARD_ENABLED_PROPERTY,
  CARRY_FORWARD_MAX_CHOICES_PROPERTY,
  CARRY_FORWARD_MODE_PROPERTY,
  CARRY_FORWARD_PRIORITY_ITEMS_PROPERTY,
  CARRY_FORWARD_SOURCES_PROPERTY,
} from "@/lib/survey-features/carry-forward/constants";
import {
  DISPLAY_MODE_CAROUSEL,
  DISPLAY_MODE_PROPERTY,
  GRID_ONLY_PROPERTIES,
} from "../constants";
import { registerMatrixCarouselSchema } from "../infrastructure/registry";

/**
 * Survey Creator 3.2.3 moved matrix row settings into a Rows category. These
 * tests pin where the matrix carousel's own properties, and the grid settings
 * it hides, sit in the property grid.
 */
type PanelMap = Record<string, string[]>;

function visiblePropertiesByPanel(element: object): PanelMap {
  const survey = new Model({ elements: [element] });
  const grid = new PropertyGridModel(survey.getAllQuestions()[0]);
  const panels: PanelMap = {};
  for (const panel of grid.survey.getAllPanels() as PanelModel[]) {
    panels[panel.name] = panel.questions
      .filter((question) => question.isVisible)
      .map((question) => question.name);
  }
  return panels;
}

function panelOf(panels: PanelMap, property: string): string | undefined {
  return Object.keys(panels).find((name) => panels[name].includes(property));
}

const MATRIX = { type: "matrix", name: "m", columns: ["a"], rows: ["r"] };
const CAROUSEL_MATRIX = {
  ...MATRIX,
  [DISPLAY_MODE_PROPERTY]: DISPLAY_MODE_CAROUSEL,
  [CARRY_FORWARD_ENABLED_PROPERTY]: true,
};

describe("Hub properties in Creator's property grid (Survey Creator 3.2.3 Rows category)", () => {
  beforeAll(() => {
    registerMatrixCarouselSchema();
  });

  it("puts the matrix row-source properties in the Rows category, after the built-in rows", () => {
    // Act
    const panels = visiblePropertiesByPanel(CAROUSEL_MATRIX);

    // Assert
    expect(panels.rows).toEqual([
      "rows",
      "rowOrder",
      "hideIfRowsEmpty",
      CARRY_FORWARD_ENABLED_PROPERTY,
      CARRY_FORWARD_SOURCES_PROPERTY,
      CARRY_FORWARD_MODE_PROPERTY,
      CARRY_FORWARD_PRIORITY_ITEMS_PROPERTY,
      CARRY_FORWARD_MAX_CHOICES_PROPERTY,
    ]);
  });

  it("shows the grid-only matrix properties in their 3.2.3 categories in grid mode", () => {
    // Act
    const panels = visiblePropertiesByPanel(MATRIX);

    // Assert
    expect(
      Object.fromEntries(
        GRID_ONLY_PROPERTIES.map((property) => [property, panelOf(panels, property)]),
      ),
    ).toEqual({
      showHeader: "columns",
      verticalAlign: "layout",
      alternateRows: "rows",
      columnMinWidth: "layout",
      rowTitleWidth: "layout",
    });
  });

  it("hides every grid-only matrix property in carousel mode, the ones in Rows and Columns included", () => {
    // Act
    const panels = visiblePropertiesByPanel(CAROUSEL_MATRIX);

    // Assert
    for (const property of GRID_ONLY_PROPERTIES) {
      expect(panelOf(panels, property)).toBeUndefined();
    }
  });
});
