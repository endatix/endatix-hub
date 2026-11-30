import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import { ConsentForm, DeviceLookup } from "../consent-form";
import { readChoice } from "../interaction";

it("renders unapproved renewal and submits only the person's explicit allow", async () => {
  // Arrange
  const submit = vi.fn().mockResolvedValue(Result.success({ message: "Recorded" }));
  render(<ConsentForm submit={submit} requestedScopes={["offline_access"]} />);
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
  render(<ConsentForm submit={submit} requestedScopes={[]} userCode="ABCD-1234" />);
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

it.each([undefined, "ABCD-2345"])("discloses what the submission list returns before consent (device code: %s)", userCode => {
  // Arrange & Act
  render(<ConsentForm submit={vi.fn()} requestedScopes={["submissions:read"]} userCode={userCode} />);

  // Assert: ListByFormId uses SubmissionMapper.MapFromDto, including JsonData,
  // Metadata and, where recorded, SubmittedBy, submitter identifiers and SubmitterProfile.
  const permission = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "Read submission answers and submitter information",
    description: /submitted answers.*counts.*metadata.*who submitted.*identifiers.*profile/i,
  });
  expect(permission.checked).toBe(false);
});

it("shows only the requested product permissions with their consequences, all unchecked", async () => {
  // Arrange
  const submit = vi.fn().mockResolvedValue(Result.success({ message: "Recorded" }));
  render(<ConsentForm submit={submit} requestedScopes={["submissions:read", "webhooks:test", "offline_access"]} />);
  const boxes = screen.getAllByRole<HTMLInputElement>("checkbox");

  // Act
  expect(boxes.map(box => [box.value, box.checked])).toEqual([
    ["submissions:read", false], ["webhooks:test", false], ["yes", false],
  ]);
  expect(screen.getByText(/Each invocation can send another event/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Send test events"));
  fireEvent.click(screen.getByRole("button", { name: "Allow" }));

  // Assert
  expect((await screen.findByRole("status")).textContent).toBe("Recorded");
  expect(readChoice(submit.mock.calls[0][0])).toMatchObject({ decision: "allow", products: ["webhooks:test"], renewal: false });
});

it("keeps webhook management independent of inspection and test sends", async () => {
  // Arrange
  const submit = vi.fn().mockResolvedValue(Result.success({ message: "Recorded" }));
  render(<ConsentForm submit={submit} requestedScopes={["webhooks:read", "webhooks:manage", "webhooks:test"]} />);
  expect(screen.getByText(/Does not authorize test sends or destination signing/)).toBeTruthy();

  // Act
  fireEvent.click(screen.getByLabelText("Change event subscriptions"));
  fireEvent.click(screen.getByRole("button", { name: "Allow" }));

  // Assert
  expect((await screen.findByRole("status")).textContent).toBe("Recorded");
  expect(readChoice(submit.mock.calls[0][0])).toMatchObject({ decision: "allow", products: ["webhooks:manage"], renewal: false });
});
