import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { stubScrollIntoView } from "@/test/stubs/scroll-into-view";
import { FormsListToolbar } from "../ui/forms-list-toolbar";

const updateUrl = vi.fn();
const setSearch = vi.fn();

vi.mock("@/components/table", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/table")>();
  return {
    ...actual,
    usePagedListUrl: () => ({
      search: "survey",
      setSearch,
      urlSearch: "survey",
      updateUrl,
      searchParams: new URLSearchParams(
        "search=survey&status=enabled&visibility=public&browse=all&page=3",
      ),
    }),
  };
});

describe("FormsListToolbar", () => {
  it("clears search, status, visibility, browse, and resets page when Clear filters is clicked", () => {
    // Arrange
    render(<FormsListToolbar variant="root" />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    // Assert
    expect(updateUrl).toHaveBeenCalledWith({
      search: null,
      status: null,
      visibility: null,
      browse: null,
      page: "1",
    });
  });

  it.each([
    [
      "a new API",
      true,
      ["All statuses", "Open", "Closed", "Not published yet"],
    ],
    ["an older API", false, ["All statuses", "Open", "Closed"]],
  ])("offers the statuses %s can filter by", async (_, supported, names) => {
    // Arrange
    stubScrollIntoView();
    render(
      <FormsListToolbar
        variant="root"
        publishStatesPromise={Promise.resolve(supported)}
      />,
    );
    await act(async () => {});

    // Act
    fireEvent.click(screen.getByRole("combobox", { name: "Form status" }));

    // Assert
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(names);
  });

  it("clears browse along with other filters on folder pages", () => {
    // Arrange
    render(<FormsListToolbar variant="folder" />);

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    // Assert
    expect(updateUrl).toHaveBeenCalledWith({
      search: null,
      status: null,
      visibility: null,
      browse: null,
      page: "1",
    });
  });
});
