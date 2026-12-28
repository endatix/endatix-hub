import { expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { signedInUserIds } from "../signed-in-user-ids.server";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/features/auth/authorization", () => ({ authorization: vi.fn() }));

const signIn = (id: string | undefined, actor: object) => {
  vi.mocked(auth).mockResolvedValue((id ? { user: { id } } : null) as never);
  vi.mocked(authorization).mockResolvedValue({
    getAuthorizationData: async () => actor,
  } as never);
};

it.each([
  ["both ids when they differ", "sub", { success: true, data: { userId: "7" } }, ["7", "sub"]],
  ["one id when they are the same", "7", { success: true, data: { userId: "7" } }, ["7"]],
  ["the session's id when the API does not answer", "7", { success: false }, ["7"]],
  ["none when nobody is signed in", undefined, { success: false }, []],
])("gives %s", async (_, session, actor, ids) => {
  // Arrange
  signIn(session, actor);

  // Act & Assert
  expect(await signedInUserIds()).toEqual(ids);
});
