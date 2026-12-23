import type { StarterTemplate } from "@/features/forms/starter-templates/starter-templates";
import type { FormTemplate } from "@/types";

/** A template to create a form from: the organization's own, or a starter every organization has. */
export type TemplateChoice =
  | { kind: "stored"; template: FormTemplate }
  | { kind: "starter"; template: StarterTemplate };

export function folderIdOfChoice(choice: TemplateChoice): string | null {
  return choice.kind === "stored" ? choice.template.folderId : null;
}

export function isSameChoice(
  a: TemplateChoice | null,
  b: TemplateChoice,
): boolean {
  return a?.kind === b.kind && a.template.id === b.template.id;
}

export function matchesSearch(
  { template }: TemplateChoice,
  search: string,
): boolean {
  const query = search.trim().toLowerCase();
  return [template.name, template.description].some((text) =>
    text?.toLowerCase().includes(query),
  );
}
