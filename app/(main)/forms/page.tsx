import { Suspense } from "react";
import { auth } from "@/auth";
import { authorization, Permissions } from "@/features/auth/authorization";
import { AssetStorageProvider } from "@/features/asset-storage/server";
import { FolderNavigationCards } from "@/features/folders/list-folders";
import { getFormsHeaderDataCached } from "@/features/folders/view-forms-header";
import {
  getFormsListPromise,
  listsPublishStates,
} from "@/features/forms/list-forms/list-forms.server";
import {
  loadFormsEmptyState,
  type FormsEmptyStateModel,
} from "@/features/forms/list-forms/load-forms-empty-state.server";
import { FormsEmptyState } from "@/features/forms/list-forms/ui/forms-empty-state";
import { FormsListSection } from "@/features/forms/list-forms/ui/forms-list-section";
import { getFormWorkspaceFlags } from "@/features/forms/form-workspace/form-workspace-flags.server";
import { FormsListSkeleton } from "@/features/forms/list-forms/ui/forms-list-skeleton";
import { listQueryKey } from "@/lib/list-page/list-query-key";
import { PagedListFrame, PagedListUrlProvider } from "@/components/table";
import { FormsListToolbar } from "@/features/forms/list-forms/ui/forms-list-toolbar";
import {
  buildFolderContextById,
  parseFormsListParams,
  resolveRootFormsViewMode,
  shouldHideFolderShortcuts,
  type FormFolderContext,
} from "@/features/forms/list-forms/utils";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { SearchX } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

interface FormsPageProps {
  searchParams?: Promise<{
    page?: string;
    pageSize?: string;
    search?: string;
    status?: string;
    visibility?: string;
    browse?: string;
  }>;
}

export default async function FormsPage({
  searchParams,
}: Readonly<FormsPageProps>) {
  const session = await auth();
  const { requireHubAccess, checkPermission } = await authorization(session);
  await requireHubAccess();

  const resolvedSearchParams = await searchParams;
  const listRequest = parseFormsListParams(resolvedSearchParams, {
    kind: "root",
  });
  const viewMode = resolveRootFormsViewMode(resolvedSearchParams);
  const hideFolders = shouldHideFolderShortcuts(resolvedSearchParams);
  const formsPromise = getFormsListPromise(listRequest, session);
  const headerDataPromise = getFormsHeaderDataCached(session?.accessToken);
  // Undefined when the folders could not be read, which is not the same as none.
  const folderContextByIdPromise = headerDataPromise.then(
    ({ folders }) => folders && buildFolderContextById(folders),
  );

  const mayPublishPromise = checkPermission(Permissions.Forms.Publish).then(
    (grant) => grant.success,
  );
  const emptyStatePromise = loadFormsEmptyState({
    checkPermission,
    viewMode,
    formsPromise,
    headerDataPromise,
  });

  return (
    <PagedListUrlProvider>
      <FormsListToolbar
        variant="root"
        publishStatesPromise={listsPublishStates(formsPromise)}
      />
      {!hideFolders && (
        <Suspense fallback={<FolderCardsSkeleton />}>
          <FormsFoldersSection headerDataPromise={headerDataPromise} />
        </Suspense>
      )}
      <AssetStorageProvider>
        <PagedListFrame
          listKey={listQueryKey(listRequest)}
          fallback={<FormsListSkeleton pageSize={listRequest.pageSize} />}
        >
          <FormsListSectionWithFolders
            formsPromise={formsPromise}
            folderContextByIdPromise={folderContextByIdPromise}
            emptyStatePromise={emptyStatePromise}
            mayPublishPromise={mayPublishPromise}
          />
        </PagedListFrame>
      </AssetStorageProvider>
    </PagedListUrlProvider>
  );
}

async function FormsListSectionWithFolders({
  formsPromise,
  folderContextByIdPromise,
  emptyStatePromise,
  mayPublishPromise,
}: Readonly<{
  formsPromise: ReturnType<typeof getFormsListPromise>;
  folderContextByIdPromise: Promise<
    ReadonlyMap<string, FormFolderContext> | undefined
  >;
  emptyStatePromise: Promise<FormsEmptyStateModel>;
  mayPublishPromise: Promise<boolean>;
}>) {
  const [folderContextById, workspaceFlags, emptyState, mayPublish] =
    await Promise.all([
      folderContextByIdPromise,
      getFormWorkspaceFlags(),
      emptyStatePromise,
      mayPublishPromise,
    ]);

  return (
    <FormsListSection
      formsPromise={formsPromise}
      scope="root"
      folderContextById={folderContextById}
      workspaceFlags={workspaceFlags}
      mayPublish={mayPublish}
      emptyState={<FormsEmptyState {...emptyState} />}
      filteredEmptyState={<NoMatchingFormsEmptyState />}
    />
  );
}

async function FormsFoldersSection({
  headerDataPromise,
}: Readonly<{
  headerDataPromise: ReturnType<typeof getFormsHeaderDataCached>;
}>) {
  const headerData = await headerDataPromise;
  if (headerData.folders === undefined || headerData.folders.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="forms-folders-heading" className="mb-6">
      <h2
        id="forms-folders-heading"
        className="mb-3 text-sm font-medium tracking-wide text-foreground"
      >
        Folders
      </h2>
      <FolderNavigationCards
        folders={headerData.folders}
        targetBasePath="/forms/folders"
      />
    </section>
  );
}

function NoMatchingFormsEmptyState() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle>No forms match your filters</EmptyTitle>
        <EmptyDescription>
          Try a different search term or adjust the status and visibility
          filters.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function FolderCardsSkeleton() {
  return (
    <div className="mb-6">
      <Skeleton className="mb-3 h-4 w-20" />
      <div className="grid-card-list">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-14 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
