import { toast } from "@/components/ui/toast";
import { getDataListTranslationCatalogAction } from "@/features/data-lists/translations/get-data-list-translation-catalog.action";
import { uploadTranslationsCsvAction } from "@/features/data-lists/translations/translations-csv.action";
import { Result } from "@/lib/result";
import { DATA_LIST_PROPERTY_NAME } from "@/lib/survey-features/data-lists/constants";
import { groupBoundQuestionTitles } from "@/lib/survey-features/data-lists/use-cases/collect-bound-data-list-ids";
import { createDataListTranslationCsvHooks } from "@/lib/survey-features/data-lists/use-cases/creator-translation-csv-hooks";
import {
  bindAddLocalePlaceholderRefresh,
  injectDataListTranslationSummaries,
  removeDataListTranslationSummaries,
  type TranslationModelLike,
} from "@/lib/survey-features/data-lists/use-cases/translation-grid-hydrate";
import type {
  DataListTranslationCatalog,
  GroupedDataListCsv,
} from "@/lib/survey-features/data-lists/use-cases/surveyjs-translation-csv";
import type {
  AfterPropertyChangedEvent,
  SurveyCreatorModel,
} from "survey-creator-core";
import "./creator-translation-bindings.css";

const WRAPPED_MODEL_KEY = "__endatixDataListTranslationCsvWrapped";
const TRANSLATION_TAB_NAME = "translation";

type TranslationCsvModel = TranslationModelLike & {
  exportToCSV: () => string;
  importFromNestedArray: (rows: string[][]) => void;
  reset: () => void;
} & Record<string, unknown>;

type TranslationTabPlugin = {
  model?: TranslationCsvModel;
};

export function bindDataListCreatorTranslations(
  creator: SurveyCreatorModel,
): () => void {
  const catalogs = new Map<string, DataListTranslationCatalog>();
  const hooks = createDataListTranslationCsvHooks({
    getCatalogs: () => [...catalogs.values()],
    persistCsvs: (csvs) => {
      void persistDataListTranslationCsvs(csvs);
    },
  });

  const wrapActiveTranslationModel = (): void => {
    const model = getTranslationCsvModel(creator);
    if (!model || model[WRAPPED_MODEL_KEY]) {
      return;
    }

    model[WRAPPED_MODEL_KEY] = true;
    const originalExport = model.exportToCSV.bind(model);
    const originalImport = model.importFromNestedArray.bind(model);
    const originalReset = model.reset.bind(model);

    model.exportToCSV = hooks.wrapExportToCsv(originalExport);
    model.importFromNestedArray =
      hooks.wrapImportFromNestedArray(originalImport);
    model.reset = () => {
      removeDataListTranslationSummaries(creator);
      originalReset();
      injectDataListTranslationSummaries(creator, catalogs);
    };
    bindAddLocalePlaceholderRefresh(model);
  };

  const loadBoundCatalogs = createBoundCatalogLoader(creator, catalogs);

  const refreshTranslationGridSummary = async (): Promise<void> => {
    if (creator.activeTab !== TRANSLATION_TAB_NAME) {
      return;
    }

    await loadBoundCatalogs();
    if (creator.activeTab !== TRANSLATION_TAB_NAME) {
      return;
    }

    wrapActiveTranslationModel();
    injectDataListTranslationSummaries(creator, catalogs);
  };

  const onActiveTabChanged = (): void => {
    if (creator.activeTab !== TRANSLATION_TAB_NAME) {
      return;
    }

    wrapActiveTranslationModel();
    void refreshTranslationGridSummary();
  };

  const onPropertyChanged = (
    _: SurveyCreatorModel,
    options: AfterPropertyChangedEvent,
  ): void => {
    if (options.propertyName !== DATA_LIST_PROPERTY_NAME) {
      return;
    }

    if (creator.activeTab !== TRANSLATION_TAB_NAME) {
      return;
    }

    void refreshTranslationGridSummary();
  };

  creator.onActiveTabChanged.add(onActiveTabChanged);
  creator.onAfterPropertyChanged.add(onPropertyChanged);
  if (creator.activeTab === TRANSLATION_TAB_NAME) {
    onActiveTabChanged();
  }

  return () => {
    creator.onActiveTabChanged.remove(onActiveTabChanged);
    creator.onAfterPropertyChanged.remove(onPropertyChanged);
  };
}

/**
 * Loads each bound data list's catalog once for the life of the binding, failed and
 * in-flight loads included, so a refresh never asks again for a list that failed.
 */
function createBoundCatalogLoader(
  creator: SurveyCreatorModel,
  catalogs: Map<string, DataListTranslationCatalog>,
): () => Promise<void> {
  const loads = new Map<string, Promise<void>>();
  const loadOnce = (dataListId: string, questionTitles: readonly string[]) => {
    if (!loads.has(dataListId)) {
      loads.set(dataListId, loadCatalog(catalogs, dataListId, questionTitles));
    }
    return loads.get(dataListId);
  };

  return async () => {
    const titlesById = groupBoundQuestionTitles(creator.survey);
    await Promise.all(
      [...titlesById].map(([id, titles]) => loadOnce(id, titles)),
    );
  };
}

async function loadCatalog(
  catalogs: Map<string, DataListTranslationCatalog>,
  dataListId: string,
  questionTitles: readonly string[],
): Promise<void> {
  const result = await getDataListTranslationCatalogAction(dataListId);
  if (Result.isError(result)) {
    toast.error(formatCatalogLoadError(questionTitles, result.message));
    return;
  }

  catalogs.set(dataListId, result.value);
}

function formatCatalogLoadError(
  questionTitles: readonly string[],
  message: string,
): string {
  const label = questionTitles.length === 1 ? "Question" : "Questions";
  const names = questionTitles.map((title) => `"${title}"`).join(", ");
  return `${label} ${names}: ${message}`;
}

function getTranslationCsvModel(
  creator: SurveyCreatorModel,
): TranslationCsvModel | null {
  const plugin = creator.getPlugin(TRANSLATION_TAB_NAME) as unknown as
    | TranslationTabPlugin
    | undefined;
  return plugin?.model ?? null;
}

async function persistDataListTranslationCsvs(
  csvs: readonly GroupedDataListCsv[],
): Promise<void> {
  const results = await Promise.all(
    csvs.map((entry) =>
      uploadTranslationsCsvAction({
        dataListId: entry.dataListId,
        csv: entry.csv,
      }),
    ),
  );
  const failed = results.find((result) => Result.isError(result));
  if (failed && Result.isError(failed)) {
    toast.error(failed.message);
    return;
  }

  toast.success("Data list translations updated.");
}
