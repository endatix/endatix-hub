import { FileText } from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FirstFormScreen } from "@/features/forms/starter-templates/ui/first-form-screen";
import { OpenCreateFormButton } from "@/features/forms/use-cases/create-form/ui/open-create-form-button";
import type { FormsEmptyStateModel } from "../load-forms-empty-state.server";

const TEXT = {
  all: {
    title: "No forms yet",
    description: "Create your first form to start collecting responses.",
    readOnlyDescription: "Forms appear here once someone creates one.",
  },
  unassigned: {
    title: "No unassigned forms yet",
    description:
      "Forms without a folder appear here. Create a new form or move an existing form out of its folder.",
    readOnlyDescription: "Forms without a folder appear here.",
  },
};

export function FormsEmptyState({
  kind,
  canCreateForms,
  organizationName,
}: Readonly<FormsEmptyStateModel>) {
  if (kind === "first-form") {
    return <FirstFormScreen organizationName={organizationName} />;
  }

  const { title, description, readOnlyDescription } = TEXT[kind];
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileText />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>
          {canCreateForms ? description : readOnlyDescription}
        </EmptyDescription>
      </EmptyHeader>
      {canCreateForms ? (
        <EmptyContent className="flex-row justify-center gap-2">
          <OpenCreateFormButton />
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
