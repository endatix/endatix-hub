import { expect, it, onTestFinished, vi } from "vitest";
import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { signedInUser } from "../signed-in-user.server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", () => ({ authorization: vi.fn() }));

const signIn = (id: string | undefined, actor: object | Promise<object>) => {
  vi.mocked(auth).mockResolvedValue((id ? { user: { id } } : null) as never);
  vi.mocked(authorization).mockResolvedValue({
    getAuthorizationData: async () => actor,
  } as never);
};

it.each([
  ["both ids when they differ", "sub", { success: true, data: { userId: "7" } }, ["7", "sub"], true],
  ["one id when they are the same", "7", { success: true, data: { userId: "7" } }, ["7"], true],
  ["the session's id when the API does not answer", "7", { success: false }, ["7"], false],
  ["none when nobody is signed in", undefined, { success: false }, [], true],
])("gives %s", async (_, session, actor, userIds, isConfirmed) => {
  // Arrange
  signIn(session, actor);

  // Act & Assert
  expect(await signedInUser()).toEqual({ userIds, isConfirmed });
});

it("does not wait for an API that never answers", async () => {
  // Arrange
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  signIn("sub", new Promise(() => {}));

  // Act
  const user = signedInUser();
  await vi.advanceTimersByTimeAsync(3_000);

  // Assert
  expect(await user).toEqual({ userIds: ["sub"], isConfirmed: false });
});
