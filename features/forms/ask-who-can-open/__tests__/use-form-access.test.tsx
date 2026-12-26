import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { openTo } from "../../publish-form/ui/__tests__/publish-dialog.harness";
import { useFormAccess } from "../use-form-access";

vi.mock("../../publish-form/publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));

it("gives every overlapping read the newest answer, and tells the page only that", async () => {
  // Arrange
  const answers: ((response: Response) => void)[] = [];
  vi.stubGlobal(
    "fetch",
    () => new Promise<Response>((resolve) => answers.push(resolve)),
  );
  const onAccess = vi.fn();
  const { result } = renderHook(() => useFormAccess("42", onAccess));
  const reads = [result.current.read(), result.current.read()];

  // Act
  answers[0](Response.json(openTo({})));
  answers[1](Response.json(openTo({ isPublic: true })));

  // Assert
  const newest = openTo({ isPublic: true });
  expect(await Promise.all(reads)).toEqual([newest, newest]);
  expect(onAccess).toHaveBeenCalledExactlyOnceWith(true);
});
