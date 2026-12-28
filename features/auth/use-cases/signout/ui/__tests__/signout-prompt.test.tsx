import "fake-indexeddb/auto";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clear, createStore } from "idb-keyval";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  openTabCopy,
  unsavedFormsOf,
} from "@/lib/survey-features/draft-autosave/draft-copies";
import { stubWebLocks } from "@/test/stubs/web-locks";
import { logoutAction } from "../../signout.action";
import { SignoutPrompt } from "../signout-prompt";

const back = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ back }) }));
vi.mock("@/features/analytics/posthog", () => ({
  useTrackEvent: () => ({ trackEvent: vi.fn(), trackException: vi.fn() }),
}));
vi.mock("../../signout.action", () => ({ logoutAction: vi.fn() }));

const copy = {
  survey: '{"title":"Edited"}',
  base: { version: "7", contentHash: "seven" },
};
/** A designer of this person, in this organization, that has an edit left. */
async function keepEdit(user: string, name: string, [tenant, form] = ["1", "42"]) {
  const tab = await openTabCopy(JSON.stringify([tenant, user, form]), name);
  await tab.keep(copy);
  return tab;
}
const signOut = () => screen.findByRole("button", { name: "Sign out" });
async function pressSignOut() {
  const button = await signOut();
  await waitFor(() => expect(button).toHaveProperty("disabled", false));
  await act(async () => {
    fireEvent.click(button);
  });
}

beforeEach(async () => {
  stubWebLocks();
  localStorage.clear();
  await clear(createStore("form-draft-copies", "copies"));
  vi.mocked(logoutAction).mockResolvedValue(undefined as never);
});

describe("signing out", () => {
  it("asks nothing more when every edit is saved", async () => {
    // Arrange
    await keepEdit("bob", "Not mine");

    // Act
    render(<SignoutPrompt userIds={["ann"]} isConfirmed />);
    await pressSignOut();

    // Assert
    await waitFor(() => expect(logoutAction).toHaveBeenCalledOnce());
    expect(screen.queryByText("Not mine")).toBeNull();
  });

  it("names the forms with unsaved edits, and offers to stay", async () => {
    // Arrange
    await keepEdit("ann", "Intake");
    await keepEdit("ann", "Exit survey", ["2", "43"]);

    // Act
    render(<SignoutPrompt userIds={["ann"]} isConfirmed />);
    fireEvent.click(await screen.findByRole("button", { name: "Stay signed in" }));

    // Assert
    screen.getByText("Intake");
    screen.getByText("Exit survey");
    expect(back).toHaveBeenCalledOnce();
    expect(logoutAction).not.toHaveBeenCalled();
    expect(await unsavedFormsOf(["ann"])).toHaveLength(2);
  });

  it("deletes the person's own copies before it leaves, and no one else's", async () => {
    // Arrange
    const tab = await keepEdit("ann", "Intake");
    await keepEdit("bob", "Exit survey", ["1", "43"]);
    let leftAtLogout: unknown;
    vi.mocked(logoutAction).mockImplementation(async () => {
      leftAtLogout = await unsavedFormsOf(["ann"]);
      return undefined as never;
    });

    // Act
    render(<SignoutPrompt userIds={["ann"]} isConfirmed />);
    await pressSignOut();

    // Assert
    await waitFor(() => expect(leftAtLogout).toEqual([]));
    expect(await unsavedFormsOf(["bob"])).toHaveLength(1);
    // Its designer, still open in another tab, stores nothing from now on.
    await expect(tab.keep(copy)).rejects.toThrow();
    expect(await unsavedFormsOf(["ann"])).toEqual([]);
  });

  it("says when it cannot delete the edits, and then signs out anyway", async () => {
    // Arrange
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(() => {
      throw new DOMException("gone", "InvalidStateError");
    });

    // Act
    render(<SignoutPrompt userIds={["ann"]} isConfirmed />);
    await pressSignOut();

    // Assert
    await screen.findByText(/Could not delete your unsaved edits/);
    expect(logoutAction).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign out anyway" }));
    });
    await waitFor(() => expect(logoutAction).toHaveBeenCalledOnce());
  });

  it("says when it does not know whose edits to look for", async () => {
    // Act
    render(<SignoutPrompt userIds={["sub"]} isConfirmed={false} />);
    await signOut();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(
      /Could not check whether .+ clear its site data/,
    );
  });

  it.each([
    [
      "fails",
      () => {
        throw new DOMException("gone", "UnknownError");
      },
    ],
    ["does not answer", () => ({}) as never],
  ])("says that it could not look when the storage %s", async (_, answer) => {
    // Arrange
    await keepEdit("ann", "Intake");
    vi.spyOn(IDBObjectStore.prototype, "getAllKeys").mockImplementation(answer);

    // Act
    render(<SignoutPrompt userIds={["ann"]} isConfirmed />);

    // Assert
    const alert = await screen.findByRole("alert", {}, { timeout: 4_000 });
    expect(alert.textContent).toMatch(/Could not check whether/);
  });

  it("works in a browser without the storage", async () => {
    // Arrange
    vi.stubGlobal("indexedDB", undefined);

    // Act
    render(<SignoutPrompt userIds={["ann"]} isConfirmed />);
    await pressSignOut();

    // Assert
    await waitFor(() => expect(logoutAction).toHaveBeenCalledOnce());
  });
});
