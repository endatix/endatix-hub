import { revalidatePath } from "next/cache";
import { formRoutes } from "@/lib/routes/form-routes";

export function revalidateFormSummaries(formId: string) {
  revalidatePath(formRoutes.overview(formId));
  revalidatePath("/forms");
  revalidatePath("/forms/folders/[folderSlug]", "page");
}
