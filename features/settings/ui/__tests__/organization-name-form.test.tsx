import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { getRedirectError } from "next/dist/client/components/redirect";
import { Component, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { patchTenantSettingsAction } from "@/features/tenant/application/patch-tenant-settings.action";
import { Result } from "@/lib/result";
import { OrganizationNameForm } from "../organization-name-form";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/ui/toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/features/tenant/application/patch-tenant-settings.action", () => ({
  patchTenantSettingsAction: vi.fn(),
}));

const field = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });

function saveAs(name: string) {
  render(<OrganizationNameForm initialName="Contoso" />);
  fireEvent.change(field(), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
}

/** Stands in for the boundary that Next puts around a page. */
class RedirectBoundary extends Component<{ children: ReactNode }> {
  state = { digest: "" };
  static getDerivedStateFromError({ digest }: { digest: string }) {
    return { digest };
  }
  render() {
    return this.state.digest || this.props.children;
  }
}

describe("OrganizationNameForm", () => {
  beforeEach(() => {
    vi.mocked(patchTenantSettingsAction).mockResolvedValue(
      Result.success(undefined),
    );
  });

  it("shows the name and that the web address stays", () => {
    // Act
    render(<OrganizationNameForm initialName="Contoso" />);

    // Assert
    expect(field().value).toBe("Contoso");
    expect(screen.getByText("The web address stays the same.")).toBeTruthy();
  });

  it("saves the name without the spaces around it and refreshes the page", async () => {
    // Act
    saveAs("  Contoso Global ");

    // Assert
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(patchTenantSettingsAction).toHaveBeenCalledExactlyOnceWith({
      name: "Contoso Global",
    });
    expect(field().value).toBe("Contoso Global");
    expect(toast.success).toHaveBeenCalledOnce();
  });

  it("saves once and keeps the focus while it saves", async () => {
    // Arrange
    const saving = Promise.withResolvers<Result<void>>();
    vi.mocked(patchTenantSettingsAction).mockReturnValue(saving.promise);
    render(<OrganizationNameForm initialName="Contoso" />);
    const button = screen.getByRole<HTMLButtonElement>("button");
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(button.textContent).toBe("Saving…"));

    // Act
    fireEvent.click(button);

    // Assert
    expect(patchTenantSettingsAction).toHaveBeenCalledOnce();
    expect(field().readOnly).toBe(true);
    expect(document.activeElement).toBe(button);
    // React waits for every running save before it settles the next test's.
    await act(async () => saving.resolve(Result.success(undefined)));
  });

  it("refuses an empty name without asking the API", () => {
    // Act
    saveAs("   ");

    // Assert
    expect(screen.getByRole("alert").textContent).toBe("Enter a name.");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().getAttribute("aria-describedby")).toContain(
      screen.getByRole("alert").id,
    );
    expect(document.activeElement).toBe(field());
    expect(patchTenantSettingsAction).not.toHaveBeenCalled();
  });

  it("shows why the API refused the name and keeps what was typed", async () => {
    // Arrange
    vi.mocked(patchTenantSettingsAction).mockResolvedValue(
      Result.validationError("The name is too long."),
    );

    // Act
    saveAs("Contoso Global");

    // Assert
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The name is too long.",
    );
    expect(field().value).toBe("Contoso Global");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("takes the error away when the name is edited", () => {
    // Arrange
    saveAs("");

    // Act
    fireEvent.change(field(), { target: { value: "C" } });

    // Assert
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps what was typed when the connection is lost", async () => {
    // Arrange
    vi.mocked(patchTenantSettingsAction).mockRejectedValue(
      new Error("offline"),
    );

    // Act
    saveAs("Contoso Global");

    // Assert
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The name could not be saved. Try again.",
    );
    expect(field().value).toBe("Contoso Global");
  });

  it("lets a redirect through when the session has ended", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(patchTenantSettingsAction).mockRejectedValue(
      getRedirectError("/signin", "push"),
    );

    // Act
    render(
      <RedirectBoundary>
        <OrganizationNameForm initialName="Contoso" />
      </RedirectBoundary>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));

    // Assert
    expect(await screen.findByText(/^NEXT_REDIRECT.*signin/)).toBeDefined();
  });

  it.each([
    ["shows a rename by someone else", undefined, "Fabrikam"],
    ["keeps what was typed over a rename by someone else", "Draft", "Draft"],
  ])("%s", (_name, typed, expected) => {
    // Arrange
    const { rerender } = render(<OrganizationNameForm initialName="Contoso" />);
    if (typed) fireEvent.change(field(), { target: { value: typed } });

    // Act
    rerender(<OrganizationNameForm initialName="Fabrikam" />);

    // Assert
    expect(field().value).toBe(expected);
  });
});
