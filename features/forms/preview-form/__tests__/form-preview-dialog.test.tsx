import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PreviewSummary } from "../preview-version";
import { FormPreviewDialog } from "../ui/form-preview-dialog";

const published: PreviewSummary = {
  neverPublished: false,
  waitingEdits: false,
  isEnabled: true,
  activeNumber: 2,
  publishedAt: "2026-11-28T09:12:00Z",
};

const open = (summary: PreviewSummary) =>
  render(
    <FormPreviewDialog
      formId="7"
      summary={summary}
      open
      onOpenChange={vi.fn()}
    />,
  );

const frameSrc = () =>
  document.querySelector("iframe")?.getAttribute("src") ?? undefined;
const versions = () => screen.queryByRole("group", { name: "Version" });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => vi.restoreAllMocks());

describe("FormPreviewDialog", () => {
  it("shows only the draft of a form that was never published", () => {
    // Act
    open({ neverPublished: true, waitingEdits: false, isEnabled: true });

    // Assert
    expect(frameSrc()).toBe("/share/7/preview?version=draft");
    expect(versions()).toBeNull();
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByText(/Nobody can open this form until/)).toBeTruthy();
  });

  it("shows the one live version when nothing waits to be published", () => {
    // Act
    open(published);

    // Assert
    expect(frameSrc()).toBe("/share/7/preview?version=live");
    expect(versions()).toBeNull();
    expect(screen.getByText("Live v2")).toBeTruthy();
    expect(screen.getByText(/This is what respondents see: v2/)).toBeTruthy();
  });

  it("opens on the draft and switches to the live version when they differ", () => {
    // Arrange
    open({ ...published, waitingEdits: true });
    expect(frameSrc()).toBe("/share/7/preview?version=draft");
    expect(screen.getByText(/Respondents still get v2/)).toBeTruthy();

    // Act
    press("Live v2");

    // Assert
    expect(frameSrc()).toBe("/share/7/preview?version=live");
    expect(screen.getByText(/This is what respondents see: v2/)).toBeTruthy();
  });

  it("does not claim that a closed form is what respondents see", () => {
    // Act
    open({ ...published, isEnabled: false });

    // Assert
    expect(screen.getByText(/The form is closed/)).toBeTruthy();
    expect(screen.queryByText(/This is what respondents see/)).toBeNull();
  });

  it("narrows the form to tablet and phone widths", () => {
    // Arrange
    open(published);

    // Act
    press("Phone");

    // Assert
    expect(document.querySelector("iframe")?.style.width).toBe("390px");
    press("Tablet");
    expect(document.querySelector("iframe")?.style.width).toBe("768px");
    press("Desktop");
    expect(document.querySelector("iframe")?.style.width).toBe("100%");
  });

  it("says that it needs a connection while offline, keeping the form", () => {
    // Arrange
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    open(published);
    const frame = document.querySelector("iframe");

    // Act
    online.mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));

    // Assert: the frame, with what was typed in it, is only hidden
    expect(screen.getByText("Preview needs a connection")).toBeTruthy();
    expect(document.querySelector("iframe")).toBe(frame);
    expect(frame?.closest("[hidden]")).not.toBeNull();

    // Act
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));

    // Assert
    expect(document.querySelector("iframe")).toBe(frame);
    expect(frame?.closest("[hidden]")).toBeNull();
  });

  it("loads a form opened while offline only once there is a connection", () => {
    // Arrange
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    open(published);
    expect(document.querySelector("iframe")).toBeNull();

    // Act
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));

    // Assert
    expect(frameSrc()).toBe("/share/7/preview?version=live");
  });

  it("keeps the frame out of session recordings", () => {
    // Act
    open(published);

    // Assert
    expect(document.querySelector("iframe")?.className).toContain(
      "ph-no-capture",
    );
  });
});
