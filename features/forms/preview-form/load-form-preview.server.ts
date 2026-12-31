import "server-only";

import type { EndatixApi } from "@/lib/endatix-api";
import {
  isForbiddenError,
  isNotFoundError,
  type ApiResult,
} from "@/lib/endatix-api/shared/api-result";
import { Result, toResult } from "@/lib/result";
import { parseSurveyJson } from "@/lib/survey-js";
import type { PreviewVersion } from "./preview-version";

export type FormPreview =
  | {
      status: "ready";
      definition: object;
      /** The form's theme JSON; none for the default. */
      theme?: string;
      customQuestions: string[];
    }
  /** Nothing to show: the reason, for the person. */
  | { status: "unavailable"; message: string };

type Form = { themeId?: string; activeDefinitionId?: string };

type Read<T> = { value: T } | { message: string };

const LOAD_FAILED = "The preview could not load. Close it and try again.";

const notAllowed = (what: string) =>
  `Your role does not allow reading ${what}, so it can't be previewed. Ask an administrator for access.`;

/** A refused or failed read never becomes a form shown without the part. */
function read<T>(result: ApiResult<T>, what: string): Read<T> {
  if (isForbiddenError(result)) return { message: notAllowed(what) };
  if (isNotFoundError(result))
    return { message: `We couldn't find ${what}. It may have been deleted.` };
  const reply = toResult(result, {
    fallbackMessage: LOAD_FAILED,
    logMessage: `Failed to load ${what} for a form preview.`,
    loggerName: "forms.preview",
    mapData: (data: T) => data,
  });
  return Result.isError(reply)
    ? { message: LOAD_FAILED }
    : { value: reply.value };
}

type Request = { api: EndatixApi; formId: string; version: PreviewVersion };

async function readDefinition(
  { api, formId, version }: Request,
  { activeDefinitionId }: Form,
): Promise<Read<string>> {
  const live = version === "live";
  if (live && !activeDefinitionId)
    return { message: "This form has no live version yet." };
  const saved = live
    ? read(await api.definitions.get(formId, activeDefinitionId!), "this form")
    : read(await api.forms.drafts.get(formId), "this form");
  return "message" in saved ? saved : { value: saved.value.jsonData };
}

async function readTheme(
  api: EndatixApi,
  { themeId }: Form,
): Promise<Read<string | undefined>> {
  if (!themeId) return { value: undefined };
  const theme = read(await api.themes.get(themeId), "the form's theme");
  return "message" in theme ? theme : { value: theme.value.jsonData };
}

type QuestionsPage = { items?: { jsonData: string }[]; totalPages?: number };

/** Every page: a form may use any of the tenant's custom questions. */
async function readCustomQuestions(api: EndatixApi): Promise<Read<string[]>> {
  const questions: string[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const reply = read(
      await api.get<QuestionsPage>(`/questions?page=${page}&pageSize=100`),
      "custom questions",
    );
    if ("message" in reply) return reply;
    questions.push(...(reply.value.items ?? []).map((item) => item.jsonData));
    totalPages = reply.value.totalPages ?? 1;
  }
  return { value: questions };
}

const unavailable = (message: string): FormPreview => ({
  status: "unavailable",
  message,
});

type Reads = [Read<string>, Read<string | undefined>, Read<string[]>];

function toPreview([saved, theme, questions]: Reads): FormPreview {
  if ("message" in saved) return unavailable(saved.message);
  if ("message" in theme) return unavailable(theme.message);
  if ("message" in questions) return unavailable(questions.message);
  const definition = parseSurveyJson(saved.value);
  if (!definition) return unavailable("This form has nothing to show yet.");
  return {
    status: "ready",
    definition,
    theme: theme.value,
    customQuestions: questions.value,
  };
}

/** What a preview needs, read as the signed-in person. Reads only. */
export async function loadFormPreview(
  api: EndatixApi,
  formId: string,
  version: PreviewVersion,
): Promise<FormPreview> {
  const form = read<Form>(await api.forms.get(formId), "this form");
  if ("message" in form) return unavailable(form.message);
  const reads = await Promise.all([
    readDefinition({ api, formId, version }, form.value),
    readTheme(api, form.value),
    readCustomQuestions(api),
  ]);
  return toPreview(reads);
}
