// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { DraftAutosave } from "../controller";
import { base, editor } from "./draft-editor-fixture";

const HUB_UPDATED = "The Hub was updated.";
/** Over `serverActions.bodySizeLimit` in next.config.ts, in half as many characters. */
const TOO_LARGE = JSON.stringify({ description: "é".repeat(10_500_000) });
const SMALLER = JSON.stringify({ title: "Smaller" });

/** An editor whose server takes every save. */
function saving() {
  const session = editor(DraftAutosave.empty(base));
  session.ports.send.mockImplementation(async ({ version, jsonData }) => ({
    kind: "saved",
    head: { ...base, version: String(BigInt(version) + BigInt(1)), jsonData },
  }));
  const view = () => session.ports.change.mock.lastCall![0];
  return { ...session, view };
}

describe("a page older than the Hub", () => {
  async function outdated() {
    const session = saving();
    session.ports.send.mockResolvedValueOnce({
      kind: "outdated",
      message: HUB_UPDATED,
    });
    session.controller.edit(SMALLER);
    await session.controller.flush();
    return session;
  }

  it("says so, keeps the edit, and never sends it again", async () => {
    // Arrange
    const { controller, ports, view } = await outdated();

    // Act: what Retry, coming online, and coming back to the tab do, also while offline.
    await controller.resume();
    ports.online.mockReturnValue(false);
    await controller.resume();
    ports.online.mockReturnValue(true);
    await controller.resume();

    // Assert
    expect(ports.send).toHaveBeenCalledOnce();
    expect(view()).toMatchObject({
      status: "outdated",
      message: HUB_UPDATED,
      count: 1,
    });
    expect(controller.localDocument).toBe(SMALLER);
  });

  it("counts an edit made after a read found out, and does not send it", async () => {
    // Arrange
    const { controller, ports, view } = saving();
    controller.outdate(HUB_UPDATED);
    expect(view()).toMatchObject({ status: "outdated", count: 0 });

    // Act
    controller.edit(SMALLER);
    await controller.flush();

    // Assert
    expect(view()).toMatchObject({ status: "outdated", count: 1 });
    expect(ports.send).not.toHaveBeenCalled();
  });

  it("first lets the author choose in a conflict", async () => {
    // Arrange
    const { controller, view } = saving();
    controller.publicationConflict({ ...base, version: "9", contentHash: "b" });

    // Act
    controller.outdate(HUB_UPDATED);

    // Assert
    expect(view().status).toBe("conflict");
  });
});

describe("a survey too large for one request", () => {
  it("is never sent, and says why each time", async () => {
    // Arrange
    const { controller, ports, view } = saving();
    controller.edit(TOO_LARGE);
    await controller.flush();
    const { message } = view();
    expect(message).toMatch(/too large/);

    // Act
    await controller.resume();

    // Assert
    expect(view()).toMatchObject({ status: "tooLarge", message, count: 1 });
    expect(ports.send).not.toHaveBeenCalled();
  });

  it("is saved once an edit makes it smaller", async () => {
    // Arrange
    const { controller, ports, view } = saving();
    controller.edit(TOO_LARGE);
    await controller.flush();

    // Act
    controller.edit(SMALLER);
    await controller.flush();

    // Assert
    expect(ports.send).toHaveBeenCalledOnce();
    expect(ports.send.mock.lastCall![0].jsonData).toBe(SMALLER);
    expect(view()).toMatchObject({ status: "saved", count: 0 });
  });

  it("is still sent when it just fits", async () => {
    // Arrange
    const { controller, ports, view } = saving();
    controller.edit(JSON.stringify({ description: "x".repeat(19_900_000) }));

    // Act
    await controller.flush();

    // Assert
    expect(ports.send).toHaveBeenCalledOnce();
    expect(view().status).toBe("saved");
  });
});
