import { Suspense } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { truncateId } from "@/components/common/truncated-id";
import { Result } from "@/lib/result";
import { addLeavingSave } from "../../../leaving-saves";
import { FormsListSection } from "../forms-list-section";
import type { FormsListResult } from "../../list-forms.server";
import type { FormFolderContext } from "../../utils";

const TRACE_ID = "00-15ceb2d6a7b35125152d10c131b11672-28c1e891c501df6c-00";

function fulfilledPromise<T>(value: T): Promise<T> {
  const promise = Promise.resolve(value) as Promise<T> & {
    status: "fulfilled";
    value: T;
  };
  promise.status = "fulfilled";
  promise.value = value;
  return promise;
}

const url = vi.hoisted(() => ({ query: "" }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/components/table", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/table")>();
  return {
    ...actual,
    usePagedListUrl: () => ({
      updateUrl: vi.fn(),
      searchParams: new URLSearchParams(url.query),
    }),
  };
});

vi.mock("@/features/forms/ui/forms-list", () => ({
  default: () => <div>forms-list</div>,
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    success: vi.fn(),
  },
}));

describe("FormsListSection", () => {
  function renderSection(formsPromise: Promise<FormsListResult>) {
    return render(
      <Suspense fallback={<div>loading</div>}>
        <FormsListSection
          formsPromise={formsPromise}
          emptyState={<div>empty</div>}
          filteredEmptyState={<div>filtered-empty</div>}
          scope="root"
        />
      </Suspense>,
    );
  }

  it("renders ResultLoadErrorView in the list slot without throwing", async () => {
    // Arrange
    const listResult: FormsListResult = Result.validationError(
      "We have a problem",
      "We have a problem",
      "ValidationError",
      { statusCode: 400, traceId: TRACE_ID },
    );

    // Act
    renderSection(fulfilledPromise(listResult));

    // Assert
    expect(
      await screen.findByRole("heading", {
        name: "We could not load this page.",
      }),
    ).toBeDefined();
    expect(screen.getByText(truncateId(TRACE_ID, 8))).toBeDefined();
    expect(screen.queryByText("empty")).toBeNull();
    expect(screen.queryByText("forms-list")).toBeNull();
  });

  it("renders the empty state when the list Result succeeds with no items", async () => {
    // Arrange
    const listResult = Result.success({
      items: [],
      page: 1,
      pageSize: 25,
      totalRecords: 0,
      totalPages: 0,
      hasNextPage: false,
    });

    // Act
    renderSection(fulfilledPromise(listResult));

    // Assert
    expect(await screen.findByText("empty")).toBeDefined();
    expect(
      screen.queryByRole("heading", { name: "We could not load this page." }),
    ).toBeNull();
  });

  describe("tells the toolbar that there is no form to filter", () => {
    const folder = new Map([["1", {} as FormFolderContext]]);
    const noFolder = new Map<string, FormFolderContext>();

    function saysNoForms(
      totalRecords: number,
      folderContextById?: ReadonlyMap<string, FormFolderContext>,
      scope: "root" | "folder" = "root",
    ) {
      const list = Result.success({
        items: totalRecords > 0 ? [{ id: "1" }] : [],
        page: 1,
        pageSize: 25,
        totalRecords,
        totalPages: 1,
        hasNextPage: false,
      }) as unknown as FormsListResult;
      const { container } = render(
        <FormsListSection
          formsPromise={fulfilledPromise(list)}
          emptyState="empty"
          filteredEmptyState="filtered-empty"
          scope={scope}
          folderContextById={folderContextById}
        />,
      );
      return container.querySelector("[data-no-forms]") !== null;
    }

    afterEach(() => {
      url.query = "";
    });

    it("in an organization without forms and folders", () => {
      // Act & Assert
      expect(saysNoForms(0, noFolder)).toBe(true);
    });

    it.each([
      ["there are forms", 1, noFolder, "root"],
      ["forms can be in a folder", 0, folder, "root"],
      ["the list is one folder's", 0, undefined, "folder"],
    ] as const)("but not when %s", (_, total, folders, scope) => {
      // Act & Assert
      expect(saysNoForms(total, folders, scope)).toBe(false);
    });

    it("but not when a filter is active", () => {
      // Arrange
      url.query = "status=disabled";

      // Act & Assert
      expect(saysNoForms(0, noFolder)).toBe(false);
    });
  });

  it("reads a restored list again only after the designer's save", async () => {
    // Arrange
    const listResult = Result.success({
      items: [],
      page: 1,
      pageSize: 25,
      totalRecords: 0,
      totalPages: 0,
      hasNextPage: false,
    });
    const first = renderSection(fulfilledPromise(listResult));
    await screen.findByText("empty");
    first.unmount();
    const save = Promise.withResolvers<void>();
    addLeavingSave(save.promise);

    // Act
    renderSection(fulfilledPromise(listResult));
    await screen.findByText("empty");
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => save.resolve());

    // Assert
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
