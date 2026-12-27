import { Result } from "@/lib/result";
import { formAccessForbidden } from "../../http/form-access-result";
import type { FormStorageAccess, FormStorageGateInput } from "../../types";
import { anonymousPublicFormStrategy } from "./anonymous-public-form.strategy";
import type { FormStorageGateRunContext } from "./gate-context";
import { formPolicyStrategy } from "./form-policy.strategy";
import { withStartedVersion } from "./with-started-version";
import {
  partialSubmissionMissing,
  tokenGateStrategy,
} from "./token-gate.strategy";

export type { FormStorageGateRunContext } from "./gate-context";

/**
 * Runs gate strategies in h415 order (fail closed):
 * - with a token: the token strategy. When an optional partial cookie names no submission,
 *   form policy must allow file view, then the anonymous public definition grants a read-only result.
 * - without one: form policy (signed-in, success only) → anonymous public definition → forbidden.
 *   The version a signed-in reader's own response was started on is added afterwards.
 */
export async function runFormStorageGateStrategies(
  gate: FormStorageGateInput,
  options: Omit<FormStorageGateRunContext, "gate">,
): Promise<Result<FormStorageAccess>> {
  const context: FormStorageGateRunContext = { gate, ...options };

  if (gate.token) {
    return runTokenGate(context);
  }

  const accessResult = await authorizeWithoutToken(context);
  return Result.isSuccess(accessResult)
    ? Result.success(await withStartedVersion(context, accessResult.value))
    : formAccessForbidden("Form access denied");
}

async function authorizeWithoutToken(
  context: FormStorageGateRunContext,
): Promise<Result<FormStorageAccess>> {
  if (context.hubAccessToken) {
    const policyResult = await formPolicyStrategy(context);
    if (Result.isSuccess(policyResult)) {
      return policyResult;
    }
  }

  return anonymousPublicFormStrategy(context);
}

async function runTokenGate(
  context: FormStorageGateRunContext,
): Promise<Result<FormStorageAccess>> {
  const tokenResult = await tokenGateStrategy(context);
  return tokenResult === partialSubmissionMissing
    ? authorizeActiveDefinitionRead(context)
    : tokenResult;
}

/** Read-only access to the active definition, for a reader whose optional partial cookie is stale. */
async function authorizeActiveDefinitionRead(
  context: FormStorageGateRunContext,
): Promise<Result<FormStorageAccess>> {
  const policy = await formPolicyStrategy({ ...context, withDefinition: false });
  if (Result.isError(policy)) return policy;
  if (!policy.value.canViewFiles) {
    return formAccessForbidden("File view is not permitted");
  }
  const access = await anonymousPublicFormStrategy(context);
  if (Result.isError(access)) return access;
  return Result.success({
    ...access.value,
    canUploadFiles: false,
    canDeleteFiles: false,
  });
}
