import { beforeEach, describe, expect, it, vi } from "vitest";
import { writerHash } from "@endatix/survey-journal/hash";
import type { FormDraft } from "@/lib/endatix-api/forms/draft-types";
import type {
  KeptText,
  TextSlot,
} from "@/lib/survey-features/draft-autosave/text-copies";
import { KEEP_TEXT_MS, textKeeper } from "../text-keeper";

const ON_SCREEN = '{"title":"draft"}';

const head = {
  version: "3",
  contentHash: "c",
  jsonData: ON_SCREEN,
} as unknown as FormDraft;

const broken = () => "error" as const;
const fine = () => undefined;

function setup(left: KeptText[] = []) {
  const slot = {
    texts: left,
    keepText: vi.fn<TextSlot["keepText"]>(async ({ text, reason }) => ({
      id: "own",
      text,
      reason,
      at: 1,
    })),
    clearText: vi.fn(async () => {}),
    adoptText: vi.fn(
      async (id: string): Promise<KeptText | undefined> =>
        left.find((one) => one.id === id),
    ),
    discardText: vi.fn(async () => {}),
    releaseText: vi.fn(async () => {}),
  } satisfies TextSlot;
  const controller = {
    onScreen: ON_SCREEN,
    savedHead: { version: "3", contentHash: "c" },
    publicationConflict: vi.fn(),
  };
  const canvas = controller as unknown as Parameters<typeof textKeeper>[1];
  return { slot, controller, keeper: textKeeper(slot, canvas, head) };
}

const wait = () => vi.advanceTimersByTimeAsync(KEEP_TEXT_MS);

async function leftText(baseOf: string): Promise<KeptText> {
  return {
    id: "left",
    text: "{",
    reason: "error",
    at: 1,
    baseHash: await writerHash(baseOf),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

describe("textKeeper", () => {
  it("keeps text that cannot be saved, with the draft it was typed on", async () => {
    // Arrange
    const { slot, keeper } = setup();

    // Act
    keeper.edited("{", broken);
    await wait();

    // Assert
    expect(slot.keepText).toHaveBeenCalledWith(
      expect.objectContaining({ text: "{", reason: "error" }),
    );
    const [[kept]] = slot.keepText.mock.calls;
    expect(await kept.baseHash).toBe(await writerHash(ON_SCREEN));
  });

  it("keeps nothing while the text can be saved", async () => {
    // Arrange
    const { slot, keeper } = setup();

    // Act
    keeper.edited("{", broken);
    keeper.edited("{}", fine);
    await wait();

    // Assert
    expect(slot.keepText).not.toHaveBeenCalled();
  });

  it("keeps the last text at once when the designer closes", () => {
    // Arrange
    const { slot, keeper } = setup();
    keeper.edited("{", broken);

    // Act
    const isKept = keeper.flush();

    // Assert
    expect(isKept).toBe(true);
    expect(slot.keepText).toHaveBeenCalledOnce();
  });

  it("says the text is not kept once the device refused it", async () => {
    // Arrange
    const { slot, keeper } = setup();
    slot.keepText.mockRejectedValue(new Error("the device is full"));
    keeper.edited("{", broken);
    await wait();

    // Act & Assert
    expect(keeper.flush()).toBe(false);
  });

  it("says nothing is kept on close when the text can be saved", () => {
    // Arrange
    const { keeper } = setup();
    keeper.edited("{}", fine);

    // Act & Assert
    expect(keeper.flush()).toBe(false);
  });

  it("clears the text once the fixed one is on the server, not before", async () => {
    // Arrange
    const { slot, keeper } = setup();
    keeper.edited("{", broken);
    await wait();
    keeper.edited("{}", fine);
    keeper.queued(1);

    // Act
    keeper.committed();

    // Assert
    expect(slot.clearText).not.toHaveBeenCalled();
    keeper.queued(0);
    expect(slot.clearText).toHaveBeenCalledOnce();
  });

  it("clears the text at once when the fixed one changed nothing", async () => {
    // Arrange
    const { slot, keeper } = setup();
    keeper.queued(0);
    keeper.edited("{", broken);
    await wait();

    // Act
    keeper.edited(ON_SCREEN, fine);
    keeper.committed();

    // Assert
    expect(slot.clearText).toHaveBeenCalledOnce();
  });

  it("keeps the text when the author types on before the save is answered", async () => {
    // Arrange
    const { slot, keeper } = setup();
    keeper.edited("{}", fine);
    keeper.queued(1);
    keeper.committed();

    // Act
    keeper.edited("{", broken);
    keeper.queued(0);
    await wait();

    // Assert
    const [cleared] = slot.clearText.mock.invocationCallOrder;
    const [kept] = slot.keepText.mock.invocationCallOrder;
    expect(cleared).toBeLessThan(kept);
  });

  it("drops the text without writing it later", async () => {
    // Arrange
    const { slot, keeper } = setup();
    keeper.edited("{", broken);

    // Act
    keeper.drop();
    await wait();

    // Assert
    expect(slot.keepText).not.toHaveBeenCalled();
    expect(slot.clearText).toHaveBeenCalledOnce();
  });

  it("opens a left text typed on the draft that is still there", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { slot, controller, keeper } = setup([left]);
    await keeper.open(left);
    const record = vi.fn(() => true);

    // Act
    keeper.recording(record)({});

    // Assert
    expect(slot.adoptText).toHaveBeenCalledWith("left");
    expect(controller.publicationConflict).not.toHaveBeenCalled();
  });

  it("asks which draft to keep when saving a left text whose draft changed", async () => {
    // Arrange
    const left = await leftText('{"title":"older"}');
    const { controller, keeper } = setup([left]);
    expect(await keeper.isMoved(left)).toBe(true);
    await keeper.open(left);
    const record = vi.fn(() => true);

    // Act
    keeper.recording(record)({ title: "mine" });

    // Assert
    expect(record).toHaveBeenCalledWith({ title: "mine" });
    expect(controller.publicationConflict).toHaveBeenCalledWith(
      expect.objectContaining({ version: "3", jsonData: ON_SCREEN }),
    );
  });

  it("asks again when the save of a moved text was refused while paused", async () => {
    // Arrange
    const left = await leftText('{"title":"older"}');
    const { controller, keeper } = setup([left]);
    await keeper.open(left);

    // Act
    keeper.recording(() => false)({});
    keeper.recording(() => true)({});

    // Assert
    expect(controller.publicationConflict).toHaveBeenCalledOnce();
  });

  it("does not offer a text that another tab took", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { slot, keeper } = setup([left]);
    slot.adoptText.mockResolvedValueOnce(undefined);

    // Act & Assert
    expect(await keeper.open(left)).toBe(false);
    expect(keeper.offered()).toEqual([]);
  });

  it("leaves saving as it was when the JSON tab does not take the text", async () => {
    // Arrange
    const left = await leftText('{"title":"older"}');
    const { controller, keeper } = setup([left]);

    // Act
    const isShown = await keeper.open(left, () => false);
    keeper.recording(() => true)({});

    // Assert
    expect(isShown).toBe(false);
    expect(controller.publicationConflict).not.toHaveBeenCalled();
  });

  it("no longer wants an opened text in the JSON tab once it is set aside", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { keeper } = setup([left]);
    let isWanted = () => false;
    let wantedAtOnce = false;
    await keeper.open(left, (_, wanted) => {
      isWanted = wanted;
      // A tab that opens at once asks before `show` has returned.
      wantedAtOnce = wanted();
      return true;
    });

    // Act
    keeper.setAside();

    // Assert
    expect([wantedAtOnce, isWanted()]).toEqual([true, false]);
    expect(keeper.offer()?.text).toBe(left.text);
  });

  it("no longer wants an opened text in the JSON tab once the changes are discarded", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { keeper } = setup([left]);
    let isWanted = () => false;
    await keeper.open(left, (_, wanted) => {
      isWanted = wanted;
      return true;
    });

    // Act
    keeper.dropAll();

    // Assert
    expect(isWanted()).toBe(false);
  });

  it("forgets its own text and the offered ones when the changes are discarded", async () => {
    // Arrange
    const { slot, keeper } = setup([await leftText(ON_SCREEN)]);

    // Act
    keeper.dropAll();

    // Assert
    expect(slot.clearText).toHaveBeenCalledOnce();
    expect(keeper.offered()).toEqual([]);
  });

  it("discards a left text", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { slot, keeper } = setup([left]);

    // Act
    keeper.discard(left);

    // Assert
    expect(slot.discardText).toHaveBeenCalledWith("left");
    expect(keeper.offered()).toEqual([]);
  });

  it("gives a left text back when the JSON tab does not take it", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { slot, keeper } = setup([left]);

    // Act
    await keeper.open(left, () => false);

    // Assert
    expect(slot.releaseText).toHaveBeenCalledOnce();
    expect(keeper.offered()).toEqual([left]);
  });

  it("shows the text the device holds now, which another tab may have changed", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { slot, keeper } = setup([left]);
    slot.adoptText.mockResolvedValueOnce({ ...left, text: "{ newer" });
    const show = vi.fn(() => true);

    // Act
    await keeper.open(left, show);

    // Assert
    expect(show).toHaveBeenCalledWith("{ newer", expect.any(Function));
  });

  it("offers nothing while the tab shows an opened text, and again once it is closed", async () => {
    // Arrange
    const newer = await leftText(ON_SCREEN);
    const older = { ...newer, id: "older" };
    const { keeper } = setup([newer, older]);
    const offers: (string | undefined)[] = [];
    keeper.subscribe(() => offers.push(keeper.offer()?.id));

    // Act
    await keeper.open(newer);
    const whileShown = keeper.offer();
    keeper.setAside();

    // Assert
    expect(whileShown).toBeUndefined();
    expect(keeper.offer()?.id).toBe("left");
    expect(offers.at(-1)).toBe("left");
  });

  it("takes no left text while the tab holds text that is not saved", async () => {
    // Arrange
    const left = await leftText(ON_SCREEN);
    const { slot, keeper } = setup([left]);
    keeper.edited("{", broken);

    // Act
    const isShown = await keeper.open(left, () => true);

    // Assert
    expect(isShown).toBe(false);
    expect(slot.adoptText).not.toHaveBeenCalled();
  });

  it("offers its own kept text once the designer is shown again", async () => {
    // Arrange
    const { slot, keeper } = setup();
    keeper.edited("{", broken);
    keeper.flush();
    await wait();

    // Act
    keeper.setAside();

    // Assert
    expect(slot.releaseText).toHaveBeenCalledOnce();
    expect(keeper.offered()).toMatchObject([{ text: "{" }]);
  });

  it("offers nothing again when the kept text was fixed", async () => {
    // Arrange
    const { keeper } = setup();
    keeper.edited("{", broken);
    await wait();
    keeper.queued(1);
    keeper.committed();

    // Act
    keeper.setAside();

    // Assert
    expect(keeper.offered()).toEqual([]);
  });

  it("keeps a later text with the draft it was typed on, not an earlier one's", async () => {
    // Arrange
    const { slot, controller, keeper } = setup();
    keeper.edited("{", broken);
    await wait();
    keeper.edited("{}", fine);
    keeper.queued(1);
    keeper.committed();
    controller.onScreen = '{"title":"later"}';

    // Act
    keeper.edited("{", broken);
    await wait();

    // Assert
    const [kept] = slot.keepText.mock.calls[1];
    expect(await kept.baseHash).toBe(await writerHash(controller.onScreen));
  });

  it("still says the newer text is kept when an older write fails late", async () => {
    // Arrange
    const { slot, keeper } = setup();
    const older = Promise.withResolvers<KeptText>();
    slot.keepText.mockReturnValueOnce(older.promise);
    keeper.edited("{", broken);
    await wait();
    keeper.edited("{[", broken);
    await wait();

    // Act
    older.reject(new Error("the device is full"));
    await wait();

    // Assert
    expect(keeper.flush()).toBe(true);
  });

  it.each([
    {
      order: "typed",
      before: (_: ReturnType<typeof textKeeper>) => {},
    },
    {
      order: "typed after a commit that the server confirmed since",
      before: (keeper: ReturnType<typeof textKeeper>) => {
        keeper.queued(1);
        keeper.committed();
        keeper.edited("{", broken);
        keeper.queued(0);
      },
    },
  ])(
    "keeps the draft of text $order before a load closed over it",
    async ({ before }) => {
      // Arrange
      const { slot, controller, keeper } = setup();
      before(keeper);
      keeper.edited("{", broken);

      // Act
      controller.onScreen = '{"title":"loaded"}';
      keeper.setAside();

      // Assert
      const [kept] = keeper.offered();
      expect(await keeper.isMoved(kept)).toBe(true);
      expect(await slot.keepText.mock.calls[0][0].baseHash).toBe(
        await writerHash(ON_SCREEN),
      );
    },
  );

  it("takes the draft on screen for text typed after valid text was closed over", async () => {
    // Arrange
    const { controller, keeper } = setup();
    keeper.edited("{}", fine);
    keeper.setAside();
    controller.onScreen = '{"title":"loaded"}';

    // Act
    keeper.edited("{", broken);
    keeper.setAside();

    // Assert
    expect(await keeper.isMoved(keeper.offered()[0])).toBe(false);
  });

  it("ends the offer when every left text is thrown away", async () => {
    // Arrange
    const { keeper } = setup([await leftText(ON_SCREEN)]);
    const offers: (string | undefined)[] = [];
    keeper.subscribe(() => offers.push(keeper.offer()?.id));

    // Act
    keeper.dropAll();

    // Assert
    expect(offers).toEqual([undefined]);
  });
});
