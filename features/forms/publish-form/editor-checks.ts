import {useRef, useEffect} from "react";
import type {SurveyCreatorModel} from "survey-creator-core";
import type {FormCheckFinding} from "@/lib/endatix-api/forms/types";
import type {AudienceVariablePresets} from "@/lib/endatix-api/audience/types";
import type {AudienceFinding} from "@/lib/personalization/authoring";
import {getFormDiagnosticsPlugin} from "@/lib/survey-features/form-diagnostics/form-diagnostics-context";
import {describeAudienceFinding} from "@/lib/survey-features/form-diagnostics/ui/audience-findings";
import {localFindings} from "./local-findings";
import {mergeFindings} from "./publication-run";

type Presets = AudienceVariablePresets | null | undefined;
function audienceFinding(f: AudienceFinding): FormCheckFinding {
  const {title, description} = describeAudienceFinding(f);
  const location = "path" in f ? f.path : f.variableName;
  return {key:`audience:${f.kind}:${location}`, code:title, message:description, severity:"warning", origin:"hub",
    blocking:false, requiresAck:true, path:{element:"elementName" in f ? f.elementName : undefined}};
}

export function useEditorChecks(json:string, presets:Presets) {
  const cached = useRef<{json:string; presets:Presets; local:FormCheckFinding[]} | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => { cached.current = {json, presets, local:localFindings(json, presets)}; }, 1000);
    return () => clearTimeout(timer);
  }, [json, presets]);
  return async (saved:string, creator:SurveyCreatorModel | null) => {
    const cache = cached.current;
    const local = cache?.json === saved && cache.presets === presets ? cache.local : localFindings(saved, presets);
    const review = creator && await getFormDiagnosticsPlugin(creator)?.audience?.review();
    // The lint report already includes unknown roots and variable collisions at the configured severity.
    const extra = review?.findings.filter(f => f.kind !== "unknown-variable" && f.kind !== "variable-collision") ?? [];
    return mergeFindings(local, extra.map(finding => audienceFinding(finding)));
  };
}
