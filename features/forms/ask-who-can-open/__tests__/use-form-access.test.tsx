import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { openTo } from "../../publish-form/ui/__tests__/publish-dialog.harness";
import { useFormAccess } from "../use-form-access";

vi.mock("../../publish-form/publication.action", () => ({
  startPublicationAction: vi.fn(),
  readPublicationAction: vi.fn(),
}));

const owner = { formId: "42", scope: "designer" };

/** Two reads that overlap, and what answers each. */
function overlap() {
  const answers: ((response: Response) => void)[] = [];
  vi.stubGlobal(
    "fetch",
    () => new Promise<Response>((resolve) => answers.push(resolve)),
  );
  const onAccess = vi.fn();
  const { result } = renderHook(() => useFormAccess(owner, onAccess));
  const reads = [result.current.read(), result.current.read()];
  return { answers, reads, onAccess };
}
const failed = () => new Response(null, { status: 503 });

it("gives every overlapping read the newest answer, and tells the page only that", async () => {
  // Arrange
  const { answers, reads, onAccess } = overlap();

  // Act
  answers[0](Response.json(openTo({})));
  answers[1](Response.json(openTo({ isPublic: true })));

  // Assert
  const newest = openTo({ isPublic: true });
  expect(await Promise.all(reads)).toEqual([newest, newest]);
  expect(onAccess).toHaveBeenCalledExactlyOnceWith(true);
});

it.each([
  { was: "public", isPublic: true, told: [[true]] },
  {
    was: "private, which can be from before a save",
    isPublic: false,
    told: [],
  },
])(
  "when the newest read fails, an older one that says $was tells the page $told",
  async ({ isPublic, told }) => {
    // Arrange
    const { answers, reads, onAccess } = overlap();

    // Act
    answers[0](Response.json(openTo({ isPublic })));
    answers[1](failed());

    // Assert
    expect(await Promise.all(reads)).toEqual([null, null]);
    expect(onAccess.mock.calls).toEqual(told);
  },
);
