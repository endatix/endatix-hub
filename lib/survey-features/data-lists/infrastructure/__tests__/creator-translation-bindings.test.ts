// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { DATA_LIST_PROPERTY_NAME } from "../../constants";
import { registerDataListGlobals } from "../registry";
import { bindDataListCreatorTranslations } from "../creator-translation-bindings";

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

const MISSING_ID = "999999999999999999";
const OTHER_MISSING_ID = "888888888888888888";

function createCreator(): SurveyCreatorModel {
  registerDataListGlobals();
  const creator = new SurveyCreatorModel({ showTranslationTab: true });
  creator.JSON = {
    pages: [
      {
        name: "page1",
        elements: [
          {
            type: "dropdown",
            name: "city",
            title: "City",
            [DATA_LIST_PROPERTY_NAME]: MISSING_ID,
          },
          { type: "dropdown", name: "town", [DATA_LIST_PROPERTY_NAME]: "" },
          { type: "text", name: "comment", title: "Comment" },
        ],
      },
    ],
  };
  return creator;
}

async function settle(): Promise<void> {
  await vi.waitFor(() => expect(getCatalog).toHaveBeenCalled());
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

describe("bindDataListCreatorTranslations with a missing data list", () => {
  beforeEach(() => {
    getCatalog.mockResolvedValue(Result.error("Data list not found."));
  });

  it("asks once and shows one message when the Translations tab opens again", async () => {
    // Arrange
    const creator = createCreator();
    bindDataListCreatorTranslations(creator);
    creator.activeTab = "translation";
    await settle();

    // Act
    creator.activeTab = "designer";
    creator.activeTab = "translation";
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("sends one request when a second refresh starts before the first load ends", async () => {
    // Arrange
    let finish: (value: unknown) => void = () => {};
    getCatalog.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const creator = createCreator();
    bindDataListCreatorTranslations(creator);
    creator.activeTab = "translation";

    // Act
    creator.activeTab = "designer";
    creator.activeTab = "translation";
    finish(Result.error("Data list not found."));
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("names the question bound to the missing data list", async () => {
    // Arrange
    const creator = createCreator();
    bindDataListCreatorTranslations(creator);

    // Act
    creator.activeTab = "translation";
    await settle();

    // Assert
    expect(toastError).toHaveBeenCalledWith(
      'Question "City": Data list not found.',
    );
  });

  it("names every question bound to the same missing data list", async () => {
    // Arrange
    const creator = createCreator();
    creator.survey
      .getQuestionByName("town")
      .setPropertyValue(DATA_LIST_PROPERTY_NAME, MISSING_ID);
    bindDataListCreatorTranslations(creator);

    // Act
    creator.activeTab = "translation";
    await settle();

    // Assert
    expect(getCatalog).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(
      'Questions "City", "town": Data list not found.',
    );
  });

  it("asks for a newly bound data list once it is set on a question", async () => {
    // Arrange
    const creator = createCreator();
    bindDataListCreatorTranslations(creator);
    creator.activeTab = "translation";
    await settle();

    // Act
    creator.survey
      .getQuestionByName("town")
      .setPropertyValue(DATA_LIST_PROPERTY_NAME, OTHER_MISSING_ID);
    creator.activeTab = "designer";
    creator.activeTab = "translation";
    await vi.waitFor(() => expect(getCatalog).toHaveBeenCalledTimes(2));

    // Assert
    expect(getCatalog).toHaveBeenLastCalledWith(OTHER_MISSING_ID);
    await vi.waitFor(() =>
      expect(toastError).toHaveBeenLastCalledWith(
        'Question "town": Data list not found.',
      ),
    );
  });
});
