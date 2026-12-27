import { RedirectType } from "next/navigation";
import { getRedirectError } from "next/dist/client/components/redirect";
import { expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { openCreatedForm } from "../open-created-form.client";

vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

it("leaves a redirect to Next instead of reporting a failure", async () => {
  // Arrange
  const redirect = getRedirectError("/signin", RedirectType.push);

  // Act
  const opening = openCreatedForm(Promise.reject(redirect), {} as never);

  // Assert
  await expect(opening).rejects.toBe(redirect);
  expect(toast.error).not.toHaveBeenCalled();
});
