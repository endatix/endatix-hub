"use client";

import type { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { usePluginValue } from "./use-plugin-value";

/** The data-lists copy's name, following the form's name while the dialog is open. */
export function CopyName({ model }: Readonly<{ model: FormDiagnosticsPlugin }>) {
  const formName = usePluginValue(model, "formName", (plugin) => plugin.formName);
  return <strong>{(formName || "Form") + " - Data Lists"}</strong>;
}
