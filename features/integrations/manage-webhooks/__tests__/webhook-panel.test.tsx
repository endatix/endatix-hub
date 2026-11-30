import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Result } from "@/lib/result/result";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import { WebhookPanel } from "../webhook-panel";

const endpoint = {
  id: "321",
  version: "1",
  url: "https://receiver.example/events",
  description: "Response receiver",
  events: ["submission.completed"],
  enabled: true,
};
const options = ["submission.completed"];

async function openAction(action: string) {
  fireEvent.keyDown(
    screen.getByRole("button", { name: `Actions for ${endpoint.url}` }),
    { key: "Enter" },
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: action }));
}

describe("WebhookPanel", () => {
  beforeEach(stubResizeObserver);
  it("reveals a newly issued signing secret until the user acknowledges it", async () => {
    // Arrange
    const submit = vi.fn().mockResolvedValue(Result.success("test-only-value"));
    render(
      <WebhookPanel
        scope="form"
        endpoints={[]}
        events={options}
        submit={submit}
      />,
    );

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
    fireEvent.change(screen.getByLabelText("URL (HTTPS)"), {
      target: { value: endpoint.url },
    });
    fireEvent.click(screen.getByLabelText(options[0]));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    // Assert
    expect(await screen.findByText("test-only-value")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I have stored it" }));
    expect(screen.queryByText("test-only-value")).toBeNull();
    expect(submit).toHaveBeenCalledWith({
      kind: "create",
      url: endpoint.url,
      description: "",
      events: options,
    });
  });

  it.each([
    ["Edit", "Save changes", "edit"],
    ["Rotate secret", "Rotate secret", "rotate"],
    ["Disable", "Disable", "disable"],
    ["Delete", "Delete", "delete"],
  ])("confirms %s for the selected endpoint", async (action, confirm, kind) => {
    // Arrange
    const submit = vi.fn().mockResolvedValue(Result.success(null));
    render(
      <WebhookPanel
        scope="tenant"
        endpoints={[endpoint]}
        events={options}
        submit={submit}
      />,
    );

    // Act
    await openAction(action);
    fireEvent.click(screen.getByRole("button", { name: confirm }));

    // Assert
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ kind, id: endpoint.id }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("never shows an acknowledged rotation secret when the endpoint is reopened", async () => {
    // Arrange
    const submit = vi.fn().mockResolvedValue(Result.success("rotation-fixture"));
    render(<WebhookPanel scope="form" endpoints={[endpoint]} events={options} submit={submit} />);

    // Act
    await openAction("Rotate secret");
    fireEvent.click(screen.getByRole("button", { name: "Rotate secret" }));
    expect(await screen.findByText("rotation-fixture")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I have stored it" }));
    await openAction("Edit");

    // Assert
    expect(screen.getByDisplayValue(endpoint.url)).toBeTruthy();
    expect(screen.queryByText("rotation-fixture")).toBeNull();
  });

  it("discards edits on cancel without changing the endpoint", async () => {
    // Arrange
    const submit = vi.fn();
    render(<WebhookPanel scope="form" endpoints={[endpoint]} events={options} submit={submit} />);
    await openAction("Edit");

    // Act
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Discard me" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await openAction("Edit");

    // Assert
    expect(screen.getByDisplayValue(endpoint.description)).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("keeps the confirmation open and reports a failed delete", async () => {
    // Arrange
    const submit = vi.fn().mockResolvedValue(Result.error("Endpoint could not be deleted."));
    render(<WebhookPanel scope="tenant" endpoints={[endpoint]} events={options} submit={submit} />);
    await openAction("Delete");

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    // Assert
    expect((await screen.findByRole("alert")).textContent).toBe("Endpoint could not be deleted.");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("blocks repeat submits and cancellation while disabling an endpoint", async () => {
    // Arrange
    const pending = Promise.withResolvers<ReturnType<typeof Result.success<null>>>();
    const submit = vi.fn(() => pending.promise);
    render(<WebhookPanel scope="form" endpoints={[endpoint]} events={options} submit={submit} />);
    await openAction("Disable");

    // Act
    const confirm = screen.getByRole<HTMLButtonElement>("button", { name: "Disable" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    // Assert
    expect(confirm.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" }).disabled).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
    pending.resolve(Result.success(null));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
