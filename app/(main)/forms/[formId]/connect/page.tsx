import { redirect } from "next/navigation";
import { formRoutes } from "@/lib/routes/form-routes";

export default async function ConnectPage({
  params,
}: Readonly<{ params: Promise<{ formId: string }> }>) {
  redirect(formRoutes.webhooks((await params).formId));
}
