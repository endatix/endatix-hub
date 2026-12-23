import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import type { EndatixApi } from "../endatix-api";
import { ApiResult, hasErrorCode } from "../shared/api-result";
import { checked } from "../shared/checked-result";
import type { DraftObservation } from "./draft-observation";
import {
  formPublicationSchema,
  type FormPublication,
  type PublicationUnavailable,
  type PublishChoices,
} from "./publication-types";
import { versionedFormRequest } from "./versioned-form-request";

/** The unfinished publication a start's 409 names, to follow instead; `undefined` for any other result. */
export function runningPublicationId(
  result: ApiResult<unknown>,
): string | undefined {
  if (!hasErrorCode(result, "publication_in_progress")) return undefined;
  return ApiResult.getErrorDetails(result)?.existingId;
}

/** Why a publication route answered 503; `undefined` for any other result. */
export function publicationUnavailable(
  result: ApiResult<unknown>,
): PublicationUnavailable | undefined {
  const details = ApiResult.getErrorDetails(result);
  if (details?.statusCode !== 503) return undefined;
  const code = ApiResult.getErrorCode(result);
  switch (code) {
    case "publication_busy":
    case "draft_busy":
      return { code, retryAfter: details.retryAfter };
    case "publication_unconfirmed":
      return { code };
    default:
      return undefined;
  }
}

/** The form publication routes: publish a saved draft, or only check it, and follow the run. */
export class FormPublications {
  constructor(private readonly api: EndatixApi) {}

  /** Publishes the observed draft in the background: follow the returned id with `get`. */
  async start(
    formId: string,
    observed: string | DraftObservation,
    choices: PublishChoices = {},
  ): Promise<ApiResult<FormPublication>> {
    // The route also runs checks, on `mode`: send the documented choices only.
    const { partials, acknowledgedFindingProofs, note } = choices;
    return this.post(formId, observed, {
      partials,
      acknowledgedFindingProofs,
      note,
    });
  }

  /**
   * Runs the publication checks and stops. Returns the draft's latest run when it has one, a failed one too.
   * `refresh` starts a new run once that one has ended; until then it also returns the unfinished run.
   */
  async check(
    formId: string,
    observed: string | DraftObservation,
    { refresh = false }: { refresh?: boolean } = {},
  ): Promise<ApiResult<FormPublication>> {
    return this.post(formId, observed, { mode: "check", refresh });
  }

  /** The latest check run of the observed draft, finished or not; a 404 when it has none. */
  async latestCheck(
    formId: string,
    observed: string | DraftObservation,
  ): Promise<ApiResult<FormPublication>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const { path, options } = request.data;
    const run = await this.api.get<unknown>(
      `${path}/publications/latest-check`,
      options,
    );
    return checked(run, formPublicationSchema, "latest check");
  }

  /** The form's unfinished publication; `null` when it has none. An API older than this route answers 404. */
  async running(formId: string): Promise<ApiResult<FormPublication | null>> {
    const form = validateEndatixId(formId, "formId");
    if (Result.isError(form)) return ApiResult.validationError(form.message);
    const read = await this.api.get<unknown>(
      `/forms/${form.value}/publications/running`,
    );
    return checked(read, formPublicationSchema.nullable(), "publication");
  }

  /** One publication or check run, by the id its start returned. */
  async get(
    formId: string,
    publicationId: string,
  ): Promise<ApiResult<FormPublication>> {
    const form = validateEndatixId(formId, "formId");
    if (Result.isError(form)) return ApiResult.validationError(form.message);
    const id = validateEndatixId(publicationId, "publicationId");
    if (Result.isError(id)) return ApiResult.validationError(id.message);
    const read = await this.api.get<unknown>(
      `/forms/${form.value}/publications/${id.value}`,
    );
    return checked(read, formPublicationSchema, "publication");
  }

  private async post(
    formId: string,
    observed: string | DraftObservation,
    body: object,
  ): Promise<ApiResult<FormPublication>> {
    const request = versionedFormRequest(formId, observed);
    if (!request.success) return request;
    const { path, options } = request.data;
    const started = await this.api.post<unknown>(
      `${path}/publications`,
      body,
      options,
    );
    return checked(started, formPublicationSchema, "publication run");
  }
}
