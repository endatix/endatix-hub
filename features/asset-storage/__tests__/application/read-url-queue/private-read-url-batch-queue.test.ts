import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import {
  PrivateReadUrlBatchQueue,
  READ_URL_FLUSH_DEBOUNCE_MS,
  READ_URL_FLUSH_MAX_WAIT_MS,
  SignedReadUrlCache,
  type FetchReadUrlBatch,
} from "@/features/asset-storage/application/read-url-queue";
import type { StorageReadRuntime } from "@/features/asset-storage/infrastructure/fetch-storage-read-urls";

const receivedAt = Date.parse("2026-12-02T10:00:00Z");
const expiresOn = "2026-12-02T10:04:00.000Z";
/** Fresh until three quarters of the four-minute lifetime have passed. */
const freshForMs = 180_000;

function grant(url: string, tag = "1") {
  return { url: `${url}?sig=${tag}`, expiresOn, expiresInSeconds: 240 };
}

describe("PrivateReadUrlBatchQueue", () => {
  let clock: { now: number };
  let cache: SignedReadUrlCache;
  let fetchBatch: Mock<FetchReadUrlBatch>;
  let onGrantsCached: Mock<(type: string) => void>;
  let queue: PrivateReadUrlBatchQueue;

  const runtime: StorageReadRuntime = {
    policyName: "public",
    formId: "1503838931194478592",
  };

  beforeEach(() => {
    vi.useFakeTimers();
    clock = { now: receivedAt };
    cache = new SignedReadUrlCache(() => clock.now);
    fetchBatch = vi.fn<FetchReadUrlBatch>();
    onGrantsCached = vi.fn();
    queue = new PrivateReadUrlBatchQueue({
      getCache: () => cache,
      fetchBatch,
      onGrantsCached,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function resolve<T>(pending: Promise<T>): Promise<T> {
    await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
    return pending;
  }

  function answerWith(tag = "1") {
    fetchBatch.mockImplementation(async (urls) => ({
      resolved: Object.fromEntries(urls.map((url) => [url, grant(url, tag)])),
    }));
  }

  it("batches multiple enqueues within debounce into one fetch", async () => {
    // Arrange
    const urlA = "http://localhost:9000/content-vault/f/1/a.svg";
    const urlB = "http://localhost:9000/content-vault/f/1/b.jpg";
    const urlC = "http://localhost:9000/content-vault/f/1/c.png";
    answerWith();

    // Act
    await resolve(
      Promise.all([
        queue.enqueue([urlA], runtime),
        queue.enqueue([urlB], runtime),
        queue.enqueue([urlC], runtime),
      ]),
    );

    // Assert
    expect(fetchBatch).toHaveBeenCalledTimes(1);
    expect(fetchBatch.mock.calls[0][0]).toEqual([urlA, urlB, urlC]);
  });

  it("dedupes concurrent enqueue for the same raw URL", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/a.jpg";
    answerWith();

    // Act
    const [mapA, mapB] = await resolve(
      Promise.all([queue.enqueue([raw], runtime), queue.enqueue([raw], runtime)]),
    );

    // Assert
    expect([mapA.get(raw), mapB.get(raw)]).toEqual([`${raw}?sig=1`, `${raw}?sig=1`]);
    expect(fetchBatch).toHaveBeenCalledTimes(1);
  });

  it("serves a grant from the cache until it is due for renewal, then signs again", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/cached.png";
    answerWith("first");
    await resolve(queue.enqueue([raw], runtime));
    answerWith("second");

    // Act
    clock.now = receivedAt + freshForMs - 1;
    const reused = await queue.enqueue([raw], runtime);
    clock.now = receivedAt + freshForMs;
    const renewed = await resolve(queue.enqueue([raw], runtime));

    // Assert
    expect([reused.get(raw), renewed.get(raw)]).toEqual([
      `${raw}?sig=first`,
      `${raw}?sig=second`,
    ]);
    expect(fetchBatch).toHaveBeenCalledTimes(2);
  });

  it("returns a grant without an expiry but never caches it", async () => {
    // Arrange
    const unsigned = "http://localhost:9000/content-vault/f/1/unsigned.png";
    fetchBatch.mockResolvedValue({ resolved: { [unsigned]: { url: unsigned } } });

    // Act
    const first = await resolve(queue.enqueue([unsigned], runtime));
    const second = await resolve(queue.enqueue([unsigned], runtime));

    // Assert
    expect([first.get(unsigned), second.get(unsigned)]).toEqual([unsigned, unsigned]);
    expect(queue.getCached(unsigned, runtime)).toBeUndefined();
    expect(fetchBatch).toHaveBeenCalledTimes(2);
    expect(onGrantsCached).not.toHaveBeenCalled();
  });

  it("asks for each request type in its own batch and never shares a grant between them", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/shared.png";
    fetchBatch.mockImplementation(async (urls, _runtime, type) => ({
      resolved: Object.fromEntries(urls.map((url) => [url, grant(url, type)])),
    }));

    // Act
    const [file, richText] = await resolve(
      Promise.all([
        queue.enqueue([raw], runtime),
        queue.enqueue([raw], runtime, "richTextImages"),
      ]),
    );

    // Assert
    expect([file.get(raw), richText.get(raw)]).toEqual([
      `${raw}?sig=urls`,
      `${raw}?sig=richTextImages`,
    ]);
    expect(fetchBatch.mock.calls.map(([urls, , type]) => [urls, type])).toEqual([
      [[raw], "urls"],
      [[raw], "richTextImages"],
    ]);
    expect(queue.getCached(raw, runtime)).toBe(`${raw}?sig=urls`);
    expect(queue.getCached(raw, runtime, "richTextImages")).toBe(
      `${raw}?sig=richTextImages`,
    );
  });

  it.each<[string, StorageReadRuntime]>([
    ["another form", { policyName: "public", formId: "2" }],
    ["a submission", { policyName: "public", formId: "1503838931194478592", submissionId: "9" }],
    ["a token", { policyName: "public", formId: "1503838931194478592", token: "t", tokenType: "AccessToken" }],
    ["a token of another type", { policyName: "public", formId: "1503838931194478592", tokenType: "SubmissionToken" }],
    ["a template", { policyName: "public", formId: "1503838931194478592", templateId: "7" }],
    ["the Hub", { policyName: "hub", formId: "1503838931194478592" }],
  ])("never serves one runtime's grant to %s", async (_label, other) => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/scoped.png";
    answerWith("first");
    await resolve(queue.enqueue([raw], runtime));
    answerWith("other");

    // Act
    const result = await resolve(queue.enqueue([raw], other));

    // Assert
    expect(result.get(raw)).toBe(`${raw}?sig=other`);
    expect(fetchBatch.mock.calls[1][1]).toEqual(other);
  });

  describe("a rich-text image read once the first partial save names the submission", () => {
    const raw = "http://localhost:9000/content-vault/f/1/before-save.png";
    const saved: StorageReadRuntime = { ...runtime, submissionId: "9" };

    it("reuses the grant read before the save, with no second read", async () => {
      // Arrange
      answerWith("before");
      await resolve(queue.enqueue([raw], runtime, "richTextImages"));
      answerWith("after");

      // Act
      const result = await resolve(queue.enqueue([raw], saved, "richTextImages"));

      // Assert
      expect(result.get(raw)).toBe(`${raw}?sig=before`);
      expect(fetchBatch).toHaveBeenCalledTimes(1);
    });

    it("waits for a read still in flight from before the save", async () => {
      // Arrange
      answerWith("before");
      const before = queue.enqueue([raw], runtime, "richTextImages");

      // Act
      const after = queue.enqueue([raw], saved, "richTextImages");
      const results = await resolve(Promise.all([before, after]));

      // Assert
      expect(results.map((result) => result.get(raw))).toEqual([
        `${raw}?sig=before`,
        `${raw}?sig=before`,
      ]);
      expect(fetchBatch).toHaveBeenCalledTimes(1);
    });

    it("reads with the submission when the read before the save was denied", async () => {
      // Arrange
      fetchBatch.mockResolvedValueOnce({ resolved: {} });
      const before = queue.enqueue([raw], runtime, "richTextImages");
      const after = queue.enqueue([raw], saved, "richTextImages");
      await resolve(before);
      answerWith("snapshot");

      // Act
      const result = await resolve(after);

      // Assert
      expect(result.get(raw)).toBe(`${raw}?sig=snapshot`);
      expect(fetchBatch.mock.calls.map(([, reader]) => reader)).toEqual([runtime, saved]);
    });

    it.each<[string, StorageReadRuntime, "urls" | "richTextImages"]>([
      ["a file read", saved, "urls"],
      ["another token", { ...saved, token: "t", tokenType: "AccessToken" }, "richTextImages"],
      ["another form", { ...saved, formId: "2" }, "richTextImages"],
    ])("never reuses it for %s", async (_label, reader, type) => {
      // Arrange
      answerWith("before");
      await resolve(queue.enqueue([raw], runtime, type));
      answerWith("after");

      // Act
      const result = await resolve(queue.enqueue([raw], reader, type));

      // Assert
      expect(result.get(raw)).toBe(`${raw}?sig=after`);
    });

    it("signs again after the reader evicts the grant it reused", async () => {
      // Arrange
      answerWith("before");
      await resolve(queue.enqueue([raw], runtime, "richTextImages"));
      await resolve(queue.enqueue([raw], saved, "richTextImages"));
      answerWith("after");

      // Act
      queue.evict(raw, saved, "richTextImages");
      const result = await resolve(queue.enqueue([raw], saved, "richTextImages"));

      // Assert
      expect(result.get(raw)).toBe(`${raw}?sig=after`);
    });

    it("never serves a grant read with the submission to a reader without one", async () => {
      // Arrange
      answerWith("saved");
      await resolve(queue.enqueue([raw], saved, "richTextImages"));
      answerWith("anonymous");

      // Act
      const result = await resolve(queue.enqueue([raw], runtime, "richTextImages"));

      // Assert
      expect(result.get(raw)).toBe(`${raw}?sig=anonymous`);
    });
  });

  it("signs a URL again after it is evicted for its runtime", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/evicted.png";
    answerWith("first");
    await resolve(queue.enqueue([raw], runtime));
    answerWith("second");

    // Act
    queue.evict(raw, runtime);
    const result = await resolve(queue.enqueue([raw], runtime));

    // Assert
    expect(result.get(raw)).toBe(`${raw}?sig=second`);
  });

  it("reports each request type whose batch cached a grant", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/notify.png";
    answerWith();

    // Act
    await resolve(queue.enqueue([raw], runtime, "richTextImages"));
    await resolve(queue.enqueue([raw], runtime));

    // Assert
    expect(onGrantsCached.mock.calls).toEqual([["richTextImages"], ["urls"]]);
  });

  it("answers null instead of hanging when the fetch throws, and asks again next time", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/throws.png";
    fetchBatch.mockRejectedValueOnce(new Error("formId is required"));
    answerWith("retry");

    // Act
    const failed = await resolve(queue.enqueue([raw], runtime));
    const retried = await resolve(queue.enqueue([raw], runtime));

    // Assert
    expect([failed.get(raw), retried.get(raw)]).toEqual([null, `${raw}?sig=retry`]);
  });

  it("sends one read-urls request at a time, in bucket order", async () => {
    // Arrange
    const raw = "http://localhost:9000/content-vault/f/1/ordered.png";
    const other: StorageReadRuntime = { policyName: "public", formId: "2" };
    const started: string[] = [];
    let answerFirst = () => {};
    fetchBatch.mockImplementation((urls, scope) => {
      started.push(scope?.formId ?? "");
      const answer = { resolved: { [urls[0]]: grant(urls[0]) } };
      return scope === runtime
        ? new Promise((done) => (answerFirst = () => done(answer)))
        : Promise.resolve(answer);
    });

    // Act
    const pending = Promise.all([queue.enqueue([raw], runtime), queue.enqueue([raw], other)]);
    await vi.advanceTimersByTimeAsync(READ_URL_FLUSH_DEBOUNCE_MS);
    const whileFirstOpen = [...started];
    answerFirst();
    await pending;

    // Assert
    expect([whileFirstOpen, started]).toEqual([
      ["1503838931194478592"],
      ["1503838931194478592", "2"],
    ]);
  });

  it("flushes at the max wait when enqueues keep postponing the debounce", async () => {
    // Arrange: one enqueue just inside each debounce window, until the max wait.
    const step = READ_URL_FLUSH_DEBOUNCE_MS - 1;
    const enqueueTimes = Array.from(
      { length: Math.ceil(READ_URL_FLUSH_MAX_WAIT_MS / step) },
      (_, i) => i * step,
    );
    const urls = enqueueTimes.map(
      (at) => `http://localhost:9000/content-vault/f/1/steady-${at}.png`,
    );
    answerWith();

    // Act
    const pending = [queue.enqueue([urls[0]], runtime)];
    for (const url of urls.slice(1)) {
      await vi.advanceTimersByTimeAsync(step);
      pending.push(queue.enqueue([url], runtime));
    }
    await vi.advanceTimersByTimeAsync(
      READ_URL_FLUSH_MAX_WAIT_MS - 1 - enqueueTimes.at(-1)!,
    );
    const justBeforeMaxWait = fetchBatch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all(pending);

    // Assert
    expect([
      justBeforeMaxWait,
      fetchBatch.mock.calls.map(([sent]) => sent),
    ]).toEqual([0, [urls]]);
  });

  it("flushes immediately when pending reaches batch size limit", async () => {
    // Arrange
    const urls = Array.from(
      { length: 50 },
      (_, i) => `http://localhost:9000/content-vault/f/1/file-${i}.png`,
    );
    answerWith();

    // Act
    await queue.enqueue(urls, runtime);

    // Assert
    expect(fetchBatch).toHaveBeenCalledTimes(1);
    expect(fetchBatch.mock.calls[0][0]).toHaveLength(50);
  });
});
