import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FormAccessLine } from "../ui/form-access-line";

const PRIVATE = { isPublic: false, isEnabled: true };

describe("FormAccessLine", () => {
  it("links to the settings for someone who may edit the form", () => {
    // Arrange
    const onNavigate = vi.fn();
    render(
      <FormAccessLine
        access={PRIVATE}
        settingsHref="/forms/7/settings"
        onNavigate={onNavigate}
      />,
    );
    const link = screen.getByRole("link", { name: "Change who can open it" });
    link.addEventListener("click", (event) => event.preventDefault());

    // Act
    fireEvent.click(link);

    // Assert
    expect(link.getAttribute("href")).toBe("/forms/7/settings");
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("is text only for someone who may not edit the form", () => {
    // Arrange
    const line = <FormAccessLine access={PRIVATE} />;

    // Act
    render(line);

    // Assert
    expect(
      screen.getByText(
        "Only people in your organization can open this form, after they sign in.",
      ),
    ).toBeDefined();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("sends an editor to the designer while the first publish is missing", () => {
    // Arrange
    const waiting = { ...PRIVATE, publishedAt: null };

    // Act
    render(
      <FormAccessLine
        access={waiting}
        settingsHref="/forms/7/settings"
        designerHref="/forms/7/design"
      />,
    );

    // Assert
    expect(screen.getByText(/not published yet/)).toBeDefined();
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual(["/forms/7/design"]);
    expect(
      screen.getByRole("link", { name: "Publish it from the designer" }),
    ).toBeDefined();
  });

  it("shows nothing when the form's access is unknown", () => {
    // Arrange
    const line = <FormAccessLine access={null} />;

    // Act
    const { container } = render(line);

    // Assert
    expect(container.textContent).toBe("");
  });
});
