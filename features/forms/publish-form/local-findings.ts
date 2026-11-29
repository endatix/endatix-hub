import { getRules, type ILintFinding } from "survey-core/linter";
import { analyzeSurvey } from "@/lib/survey-features/form-diagnostics/form-diagnostics-logic";
import { diagnosticIssues } from "@/lib/survey-features/form-diagnostics/diagnostic-issues";
import {
  lintRules,
  runLint,
  isUnknownRoot,
} from "@/lib/survey-features/survey-lint/lint";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import type { AudienceVariablePresets } from "@/lib/endatix-api/audience/types";
import { toSurveyPresets } from "@/lib/personalization/to-survey-presets";
import { mergeFindings } from "./publication-run";
import { publicationReferences } from "./reference-roots";

const rules = lintRules([
  "name/duplicate",
  "choices/duplicate",
  "name/reserved",
  "element/unknown-type",
  "reference/unknown",
  "variable/collision",
  ...getRules()
    .filter((rule) => rule.id.startsWith("cycle/"))
    .map((rule) => rule.id),
]);

function lintFinding(f: ILintFinding): FormCheckFinding {
  const location = JSON.stringify([f.elementName ?? f.path, f.reason, f.messageData]);
  return {
    code: f.ruleId,
    key: `lint:${f.ruleId}:${location}`,
    severity: "warning",
    origin: "hub",
    blocking: false,
    requiresAck: true,
    message: f.message,
    path: { element: f.elementName, property: f.path },
  };
}

function diagnosticFindings(json: string) {
  return diagnosticIssues(analyzeSurvey(json)).map(
    (issue): FormCheckFinding => ({
      key: `diagnostics:${issue.title}`,
      code: issue.title,
      message: issue.description,
      severity: issue.severity === "info" ? "info" : "warning",
      blocking: false,
      requiresAck: issue.severity !== "info",
      origin: "hub",
      path: {},
    }),
  );
}

function unmatchedReference(findings: Map<string,FormCheckFinding & {data:{root:string;count:number}}>, f:ILintFinding, requiresAck:boolean) {
  const root = String(f.messageData.root).toLowerCase();
  const key = `lint:reference/unknown:${root}`;
  const prior = findings.get(key);
  if (prior) { prior.data.count++; return; }
  findings.set(key, {...lintFinding(f), key, data:{root,count:1}, requiresAck, severity:requiresAck ? "warning" : "info"});
}

function independentLint(findings:ILintFinding[], references:ReturnType<typeof publicationReferences>) {
  const independent: FormCheckFinding[] = [];
  const unmatched = new Map<string,FormCheckFinding & {data:{root:string;count:number}}>();
  for (const finding of findings) {
    if (!isUnknownRoot(finding)) independent.push(lintFinding(finding));
    else if (!references.consume(finding)) unmatchedReference(unmatched, finding, references.requiresAck);
  }
  return [...independent, ...unmatched.values()];
}

export function localFindings(json: string, presets?: AudienceVariablePresets | null) {
  try {
    const findings = runLint(JSON.parse(json), rules, presets ? toSurveyPresets(presets) : undefined);
    const references = publicationReferences(json, presets);
    return mergeFindings(diagnosticFindings(json), references.findings, independentLint(findings, references));
  } catch {
    // Still request the server report: it can locate the part the designer could not inspect.
    const incomplete: FormCheckFinding = {
      key:"lint/check-incomplete", code:"lint/check-incomplete", message:"The designer could not check this draft. Check its JSON before publishing.",
      severity:"error", blocking:true, requiresAck:false, origin:"hub", path:{},
    };
    return [incomplete];
  }
}
