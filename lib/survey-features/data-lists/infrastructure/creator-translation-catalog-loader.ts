import { toast } from "@/components/ui/toast";
import { getDataListTranslationCatalogAction } from "@/features/data-lists/translations/get-data-list-translation-catalog.action";
import { ErrorType, Result } from "@/lib/result";
import {
  formatCatalogLoadFailures,
  type CatalogLoadFailure,
} from "@/lib/survey-features/data-lists/use-cases/format-catalog-load-failures";
import { groupBoundQuestionNames } from "@/lib/survey-features/data-lists/use-cases/group-bound-question-names";
import type { DataListTranslationCatalog } from "@/lib/survey-features/data-lists/use-cases/surveyjs-translation-csv";
import type { SurveyCreatorModel } from "survey-creator-core";

const LOAD_FAILED_MESSAGE = "Data list translations couldn't be loaded.";

type CatalogLoadOutcome =
  | { loaded: true }
  | { loaded: false; message: string; permanent: boolean };

/**
 * Loads the translation catalogs of the data lists bound in the Designer survey, for the
 * Translations tab. Each list is asked for at most once while a load is running, and never
 * again once it is missing (404) or its id is invalid. A failure that may pass (a server
 * error, a thrown action) is asked again on the next refresh. Each refresh shows one message
 * for every list that failed in it, so a form with hundreds of missing lists shows one toast.
 */
export function createBoundCatalogLoader(
  creator: SurveyCreatorModel,
  catalogs: Map<string, DataListTranslationCatalog>,
): () => Promise<void> {
  const loads = new Map<string, Promise<CatalogLoadOutcome>>();

  return async () => {
    const namesById = groupBoundQuestionNames(creator.survey);
    const waiting = [...namesById.keys()].flatMap((id) => loads.get(id) ?? []);
    const started = [...namesById]
      .filter(([dataListId]) => !loads.has(dataListId))
      .map(async ([dataListId, questionNames]) =>
        toFailure(await startLoad(loads, catalogs, dataListId), questionNames),
      );
    const [failures] = await Promise.all([Promise.all(started), ...waiting]);
    reportFailures(failures);
  };
}

/** Starts a load and forgets it again when it fails for a reason that may pass. */
function startLoad(
  loads: Map<string, Promise<CatalogLoadOutcome>>,
  catalogs: Map<string, DataListTranslationCatalog>,
  dataListId: string,
): Promise<CatalogLoadOutcome> {
  const load = loadCatalog(catalogs, dataListId).then((outcome) => {
    if (!outcome.loaded && !outcome.permanent) {
      loads.delete(dataListId);
    }
    return outcome;
  });
  loads.set(dataListId, load);
  return load;
}

async function loadCatalog(
  catalogs: Map<string, DataListTranslationCatalog>,
  dataListId: string,
): Promise<CatalogLoadOutcome> {
  try {
    const result = await getDataListTranslationCatalogAction(dataListId);
    if (Result.isError(result)) {
      const permanent =
        result.statusCode === 404 ||
        result.errorType === ErrorType.ValidationError;
      return { loaded: false, message: result.message, permanent };
    }

    catalogs.set(dataListId, result.value);
    return { loaded: true };
  } catch {
    return { loaded: false, message: LOAD_FAILED_MESSAGE, permanent: false };
  }
}

function toFailure(
  outcome: CatalogLoadOutcome,
  questionNames: readonly string[],
): CatalogLoadFailure | null {
  return outcome.loaded ? null : { questionNames, message: outcome.message };
}

function reportFailures(failures: readonly (CatalogLoadFailure | null)[]) {
  const failed = failures.filter((failure) => failure !== null);
  if (failed.length > 0) {
    toast.error(formatCatalogLoadFailures(failed));
  }
}
