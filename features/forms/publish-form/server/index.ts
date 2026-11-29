import "server-only";
import { editorScope } from "../../edit-draft/editor-scope";
import { formPublishFlag } from "@/lib/feature-flags/form-publish.server";
import { isFormVersion } from "@/lib/utils/type-validators";
import { type authorization, isPermissionDenied, Permissions } from "@/features/auth/authorization";
import type { CreatedForm } from "../first-publication";
import { localFindings } from "../local-findings";
import { needsReview } from "../publication-run";
import { getSession } from "@/features/auth";
import { EndatixApi } from "@/lib/endatix-api";
import { personalizationFlag } from "@/lib/feature-flags";
import { Result, toResult } from "@/lib/result";
import { reviewAudience } from "@/lib/personalization/coverage";
export type { CreatedForm };

type Access = Awaited<ReturnType<typeof authorization>>;

async function requiresDesignerReview(id: string, json: string) {
  if (!await personalizationFlag()) return needsReview(localFindings(json), []);
  const api = new EndatixApi(await getSession());
  const variables = toResult(await api.audience.getVariables(id), {
    fallbackMessage:"Audience checks are unavailable.",logMessage:"Could not check the created form's audience.",loggerName:"forms.publish",
  });
  if (Result.isError(variables)) throw new Error("Could not complete audience checks.");
  if (needsReview(localFindings(json, variables.value.variablePresets), [])) return true;
  return reviewAudience(JSON.parse(json), variables.value).findings
    .some(finding => finding.kind !== "unknown-variable" && finding.kind !== "variable-collision");
}

async function prepareReview(created: {id:string;version:string}, json:string, access:Access): Promise<CreatedForm> {
  const {id,version} = created;
  const grant = await access.checkAllPermissions([Permissions.Forms.Edit, Permissions.Forms.Publish]);
  if (isPermissionDenied(grant)) return { id, notice:"Form created. You cannot publish this form." };
  if (!grant.success) return { id, notice:`Form created. ${grant.error.message}` };
  const actor = await access.getAuthorizationData();
  if (!actor.success) return { id, notice:"Form created. Publication access could not be verified." };
  const scope = editorScope(actor.data, id);
  return { id, observation: { version, scope }, review: await requiresDesignerReview(id, json) };
}

export async function describeCreatedForm(
  { id, draftVersion }: { id: string; draftVersion?: string },
  access: Access,
  json: string,
): Promise<CreatedForm> {
  try {
    const enabled = await formPublishFlag();
    if (draftVersion === undefined && !enabled) return { id };
    if (!enabled) return { id, notice: "Draft created. Publishing is disabled." };
    if (!isFormVersion(draftVersion) || draftVersion.startsWith("0"))
      return { id, notice: "Form created. The API did not return a saved draft version to publish." };
    return await prepareReview({id,version:draftVersion},json,access);
  } catch {
    return { id, notice: "Form created. Publication checks could not be prepared." };
  }
}
