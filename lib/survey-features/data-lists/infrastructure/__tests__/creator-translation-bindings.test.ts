// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PanelModel } from "survey-core";
import { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { DATA_LIST_PROPERTY_NAME } from "../../constants";
import type { DataListTranslationCatalog } from "../../use-cases/surveyjs-translation-csv";
import { DATA_LIST_HEADER_GROUP_PREFIX } from "../../use-cases/translation-grid-hydrate";
import { bindDataListCreatorTranslations } from "../creator-translation-bindings";
import { registerDataListGlobals } from "../registry";
import {
  missingDataListId,
  missingDataListsForm,
} from "./fixtures/missing-data-lists-form";

const { getCatalog, toastError } = vi.hoisted(() => ({
  getCatalog: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock(
  "@/features/data-lists/translations/get-data-list-translation-catalog.action",
  () => ({ getDataListTranslationCatalogAction: getCatalog }),
);
vi.mock("@/features/data-lists/translations/translations-csv.action", () => ({
  uploadTranslationsCsvAction: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  toast: { error: toastError, success: vi.fn() },
}));

const NOT_FOUND = Result.error("Data list not found.", undefined, undefined, {
  statusCode: 404,
});
const SERVER_ERROR = Result.error(
  "Failed to load data list for translations.",
  undefined,
  undefined,
  { statusCode: 500 },
);

function createCreator(form: object): SurveyCreatorModel {
  registerDataListGlobals();
  const creator = new SurveyCreatorModel({ showTranslationTab: true });
  creator.JSON = form;
  bindDataListCreatorTranslations(creator);
  return creator;
}

function reopenTranslations(creator: SurveyCreatorModel): void {
  creator.activeTab = "designer";
  creator.activeTab = "translation";
}

/** Lets every pending load, toast and summary injection finish. */
async function settle(): Promise<void> {
  for (let tick = 0; tick < 3; tick++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function summaryPanelNames(creator: SurveyCreatorModel): string[] {
  const plugin = creator.getPlugin("translation") as unknown as {
    model: { stringsSurvey: { getAllPanels: () => PanelModel[] } };
  };
  return plugin.model.stringsSurvey
    .getAllPanels()
    .map((panel) => panel.name)
    .filter((name) => name.startsWith(DATA_LIST_HEADER_GROUP_PREFIX));
}

function catalogFor(dataListId: string): DataListTranslationCatalog {
  return {
    dataListId,
    name: "Cities",
    availableLocales: ["es"],
    items: [{ value: "a", labels: { default: "Alpha", es: "Alfa" } }],
  };
}

describe("bindDataListCreatorTranslations with missing data lists", () => {
  beforeEach(() => {
    getCatalog.mockResolvedValue(NOT_FOUND);
  });

  it("asks once per list and shows one message for a form with 474 missing lists", async () => {
    // Arrange
    const creator = createCreator(missingDataListsForm(474));

    // Act
    creator.activeTab = "translation";
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(474);
    expect(new Set(getCatalog.mock.calls.map(([id]) => id)).size).toBe(474);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(
      'Questions "q1", "q2", "q3" and 471 more: Data list not found. (474 data lists)',
    );
  });

  it("doesn't ask again or show another message when the Translations tab opens again", async () => {
    // Arrange
    const creator = createCreator(missingDataListsForm(1));
    creator.activeTab = "translation";
    await settle();

    // Act
    reopenTranslations(creator);
    reopenTranslations(creator);
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(
      'Question "q1": Data list not found.',
    );
  });

  it("sends one request when a second refresh starts before the first load ends", async () => {
    // Arrange
    let finish: (value: unknown) => void = () => {};
    getCatalog.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const creator = createCreator(missingDataListsForm(1));
    creator.activeTab = "translation";

    // Act
    reopenTranslations(creator);
    finish(NOT_FOUND);
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask again when a data-list property changes on the Translations tab", async () => {
    // Arrange
    const creator = createCreator(missingDataListsForm(2));
    creator.activeTab = "translation";
    await settle();

    // Act
    creator.survey
      .getQuestionByName("q2")
      .setPropertyValue(DATA_LIST_PROPERTY_NAME, missingDataListId(0));
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(2);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("asks once for a list newly bound on the Translations tab", async () => {
    // Arrange
    const creator = createCreator(missingDataListsForm(1));
    creator.activeTab = "translation";
    await settle();
    const question = creator.survey.getQuestionByName("q1");

    // Act
    question.setPropertyValue(DATA_LIST_PROPERTY_NAME, missingDataListId(7));
    await settle();
    question.setPropertyValue(DATA_LIST_PROPERTY_NAME, missingDataListId(0));
    question.setPropertyValue(DATA_LIST_PROPERTY_NAME, missingDataListId(7));
    await settle();

    // Assert
    expect(getCatalog.mock.calls.map(([id]) => id)).toEqual([
      missingDataListId(0),
      missingDataListId(7),
    ]);
    expect(toastError).toHaveBeenCalledTimes(2);
  });

  it("asks again on the next open after a server error", async () => {
    // Arrange
    getCatalog.mockResolvedValueOnce(SERVER_ERROR);
    getCatalog.mockResolvedValueOnce(
      Result.success(catalogFor(missingDataListId(0))),
    );
    const creator = createCreator(missingDataListsForm(1));
    creator.activeTab = "translation";
    await settle();

    // Act
    reopenTranslations(creator);
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(2);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(summaryPanelNames(creator)).toEqual([
      `${DATA_LIST_HEADER_GROUP_PREFIX}${missingDataListId(0)}`,
    ]);
  });

  it("keeps the summary of a list that loaded when another list's load throws", async () => {
    // Arrange
    getCatalog.mockImplementation(async (dataListId: string) => {
      if (dataListId === missingDataListId(1)) {
        throw new TypeError("Failed to fetch");
      }
      return Result.success(catalogFor(dataListId));
    });
    const creator = createCreator(missingDataListsForm(2));

    // Act
    creator.activeTab = "translation";
    await settle();
    reopenTranslations(creator);
    await settle();

    // Assert
    expect(summaryPanelNames(creator)).toEqual([
      `${DATA_LIST_HEADER_GROUP_PREFIX}${missingDataListId(0)}`,
    ]);
    expect(getCatalog.mock.calls.map(([id]) => id)).toEqual([
      missingDataListId(0),
      missingDataListId(1),
      missingDataListId(1),
    ]);
    expect(toastError).toHaveBeenCalledWith(
      'Question "q2": Data list translations couldn\'t be loaded.',
    );
  });
});
