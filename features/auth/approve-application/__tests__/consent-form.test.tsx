import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { ConsentForm, DeviceLookup } from "../consent-form";

it("renders unapproved renewal and submits only the person's explicit allow", async () => {
  // Arrange
  const submit = vi.fn().mockResolvedValue(Result.success({ message: "Recorded" }));
  render(<ConsentForm submit={submit} renewal />);
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  expect(submit).not.toHaveBeenCalled();

  // Act
  fireEvent.click(screen.getByRole("button", { name: "Allow" }));

  // Assert
  expect((await screen.findByRole("status")).textContent).toBe("Recorded");
  expect(submit.mock.calls[0][0].get("decision")).toBe("allow");
  expect(submit.mock.calls[0][0].has("renewal")).toBe(false);
});

it("allows denial without supplying a matching device code", async () => {
  // Arrange
  const submit = vi.fn().mockResolvedValue(Result.success({ message: "Denied" }));
  render(<ConsentForm submit={submit} renewal={false} userCode="ABCD-1234" />);
  expect(screen.getByText("ABCD-1234")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();

  // Act
  fireEvent.click(screen.getByRole("button", { name: "Deny" }));

  // Assert
  expect((await screen.findByRole("status")).textContent).toBe("Denied");
  expect(submit.mock.calls[0][0].get("decision")).toBe("deny");
});

it("device entry offers lookup only", () => {
  // Arrange & Act
  const submit = vi.fn();
  render(<DeviceLookup submit={submit} />);

  // Assert
  expect(screen.getByRole("button", { name: "Review sign-in request" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
  expect(submit).not.toHaveBeenCalled();
});
