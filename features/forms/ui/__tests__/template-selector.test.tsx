import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockMatchMedia } from "@/__tests__/utils/mock-match-media";
import { getTemplatesAction } from "@/features/form-templates/application/get-templates.action";
import { Result } from "@/lib/result";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import type { FormTemplate } from "@/types";
import TemplateSelector from "../template-selector";

vi.mock("@/features/form-templates/application/get-templates.action", () => ({
  getTemplatesAction: vi.fn(),
}));

const STORED: FormTemplate = {
  id: "9",
  name: "Exit interview",
  description: "For people who leave",
  createdAt: new Date("2026-01-01"),
  folderId: null,
};
const onTemplateSelect = vi.fn();
const onPreviewTemplate = vi.fn();

function openList() {
  render(
    <TemplateSelector
      onTemplateSelect={onTemplateSelect}
      onPreviewTemplate={onPreviewTemplate}
    />,
  );
  fireEvent.click(screen.getByRole("combobox"));
}
const optionNames = () =>
  screen.getAllByRole("option").map((option) => option.textContent);

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  vi.resetAllMocks();
  mockMatchMedia(true);
  stubResizeObserver();
  vi.mocked(getTemplatesAction).mockResolvedValue(Result.success([STORED]));
});

describe("TemplateSelector", () => {
  it("lists the organization's own templates, then the starters", async () => {
    // Act
    openList();
    await screen.findByText("Exit interview");

    // Assert
    expect(optionNames()).toEqual([
      expect.stringContaining("Exit interview"),
      expect.stringContaining("Customer feedback"),
      expect.stringContaining("Event registration"),
      expect.stringContaining("Contact request"),
      expect.stringContaining("Employee survey"),
    ]);
  });

  it("previews a stored template but not a starter", async () => {
    // Arrange
    openList();
    const stored = (await screen.findByText("Exit interview")).closest(
      "[role=option]",
    ) as HTMLElement;
    const starter = screen.getByRole("option", { name: /Contact request/ });

    // Act
    fireEvent.mouseEnter(starter);
    fireEvent.mouseEnter(stored);

    // Assert
    expect(within(starter).queryByRole("button")).toBeNull();
    fireEvent.click(within(stored).getByRole("button"));
    expect(onPreviewTemplate).toHaveBeenCalledWith("9");
  });

  it("selects a starter and shows its description", async () => {
    // Arrange
    openList();
    await screen.findByText("Exit interview");

    // Act
    fireEvent.click(screen.getByRole("option", { name: /Employee survey/ }));

    // Assert
    expect(onTemplateSelect).toHaveBeenCalledWith({
      kind: "starter",
      template: expect.objectContaining({ id: "employee-survey" }),
    });
    expect(screen.getByRole("combobox").textContent).toBe("Employee survey");
    expect(screen.getByText(/it records who answered/)).toBeTruthy();
  });

  it.each([
    ["registration", ["Event registration"]],
    ["who leave", ["Exit interview"]],
  ])("searches names and descriptions for %j", async (search, expected) => {
    // Arrange
    openList();
    await screen.findByText("Exit interview");

    // Act
    fireEvent.change(screen.getByPlaceholderText("Search templates..."), {
      target: { value: search },
    });

    // Assert
    expect(optionNames()).toEqual(
      expected.map((name) => expect.stringContaining(name)),
    );
  });

  it("says when nothing matches", async () => {
    // Arrange
    openList();
    await screen.findByText("Exit interview");

    // Act
    fireEvent.change(screen.getByPlaceholderText("Search templates..."), {
      target: { value: "zzz" },
    });

    // Assert
    expect(screen.getByText("No templates found.")).toBeTruthy();
  });

  it.each([
    [
      "are refused",
      () => Promise.resolve(Result.error<FormTemplate[]>("Down")),
    ],
    ["cannot be reached", () => Promise.reject(new Error("offline"))],
  ])("keeps the starters when the stored templates %s", async (_, answer) => {
    // Arrange
    vi.mocked(getTemplatesAction).mockImplementation(answer);

    // Act
    openList();

    // Assert
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(optionNames()).toHaveLength(4);
  });

  it("says when no starter matches after the stored templates failed to load", async () => {
    // Arrange
    vi.mocked(getTemplatesAction).mockResolvedValue(Result.error("Down"));
    openList();
    await screen.findByRole("alert");

    // Act
    fireEvent.change(screen.getByPlaceholderText("Search templates..."), {
      target: { value: "zzz" },
    });

    // Assert
    expect(screen.getByText("No templates found.")).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
