import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { patchTenantSettingsAction } from "@/features/tenant/application/patch-tenant-settings.action";
import { Result } from "@/lib/result";
import { OrganizationNameForm } from "../organization-name-form";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/ui/toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/features/tenant/application/patch-tenant-settings.action", () => ({
  patchTenantSettingsAction: vi.fn(),
}));

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });

function saveAs(name: string) {
  render(<OrganizationNameForm initialName="Contoso" />);
  fireEvent.change(field(), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
}

describe("OrganizationNameForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
  });

  it("refuses an empty name without asking the API", () => {
    // Act
    saveAs("   ");

    // Assert
    expect(screen.getByRole("alert").textContent).toBe("Enter a name.");
    expect(field().getAttribute("aria-invalid")).toBe("true");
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
});
