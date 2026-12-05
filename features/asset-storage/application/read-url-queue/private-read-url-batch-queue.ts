import type {
  StorageReadRequestType,
  StorageReadRuntime,
} from "../../infrastructure/fetch-storage-read-urls";
import type {
  ReadUrlResolvedEntry,
  ReadUrlsResponse,
} from "../../use-cases/resolve-read-urls/resolve-read-urls";
import type { SignedReadUrlCache } from "./signed-read-url-cache";

/** Matches Hub gate limit in form-access/parse/parse-read-urls-body.ts */
export const MAX_READ_URL_BATCH_SIZE = 50;

export const READ_URL_FLUSH_DEBOUNCE_MS = 20;
export const READ_URL_FLUSH_MAX_WAIT_MS = 100;

export type FetchReadUrlBatch = (
  urls: string[],
  runtime: StorageReadRuntime | null,
  type: StorageReadRequestType,
) => Promise<ReadUrlsResponse | null>;

export interface PrivateReadUrlBatchQueueDeps {
  /** Grants shared by every reader of the queue, each kept until it is due for renewal. */
  getCache: () => SignedReadUrlCache;
  fetchBatch: FetchReadUrlBatch;
  /** Called after a batch of `type` cached at least one new grant. */
  onGrantsCached: (type: StorageReadRequestType) => void;
}

/**
 * A resolved read URL. A signed grant carries `expiresOn` (ISO 8601) and `expiresInSeconds`,
 * the lifetime the provider signed it with; an unsigned URL carries neither.
 */
export interface ReadUrlGrant {
  url: string;
  expiresOn?: string;
  expiresInSeconds?: number;
}

interface BucketState {
  runtime: StorageReadRuntime | null;
  type: StorageReadRequestType;
  pending: Set<string>;
  resolversByUrl: Map<string, (value: ReadUrlGrant | null) => void>;
  promiseByUrl: Map<string, Promise<ReadUrlGrant | null>>;
}

function toGrant(entry: ReadUrlResolvedEntry | undefined): ReadUrlGrant | null {
  if (entry === undefined || !("url" in entry) || entry.url.length === 0) {
    return null;
  }
  return "expiresOn" in entry
    ? {
        url: entry.url,
        expiresOn: entry.expiresOn,
        expiresInSeconds: entry.expiresInSeconds,
      }
    : { url: entry.url };
}

/**
 * One batch per request type and runtime: a grant is issued for one read-urls body and one
 * form, template, submission or token, so it never serves another. JSON keeps every field
 * apart, whatever characters an id or token holds.
 */
function bucketKey(
  type: StorageReadRequestType,
  runtime: StorageReadRuntime | null,
): string {
  return JSON.stringify([
    type,
    runtime?.policyName ?? null,
    runtime?.formId ?? null,
    runtime?.templateId ?? null,
    runtime?.submissionId ?? null,
    runtime?.token ?? null,
    runtime?.tokenType ?? null,
  ]);
}

function grantKey(
  url: string,
  type: StorageReadRequestType,
  runtime: StorageReadRuntime | null,
): string {
  return JSON.stringify([bucketKey(type, runtime), url]);
}

/**
 * Batches private storage read-url requests (debounced) with per-URL promise dedupe,
 * and serves each reader's cached grant until it is due for renewal.
 * Mirrors {@link SubmissionQueue} structure; AssetStorageClientProvider owns the only instance.
 */
export class PrivateReadUrlBatchQueue {
  private readonly buckets = new Map<string, BucketState>();

  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null;

  private firstEnqueueAt: number | null = null;

  private isFlushing = false;

  constructor(private readonly deps: PrivateReadUrlBatchQueueDeps) {}

  /** The cached grant for a reader, while it is not due for renewal. */
  getCached(
    url: string,
    runtime: StorageReadRuntime | null,
    type: StorageReadRequestType = "urls",
  ): string | undefined {
    return this.deps.getCache().get(grantKey(url, type, runtime));
  }

  /** Drops a reader's cached grant, so the next request signs the URL again. */
  evict(
    url: string,
    runtime: StorageReadRuntime | null,
    type: StorageReadRequestType = "urls",
  ): void {
    this.deps.getCache().delete(grantKey(url, type, runtime));
  }

  async enqueue(
    urls: string[],
    runtime: StorageReadRuntime | null,
    type: StorageReadRequestType = "urls",
  ): Promise<Map<string, string | null>> {
    const unique = [...new Set(urls.filter((u) => u.length > 0))];
    const settled = await Promise.all(
      unique.map(async (url) => {
        const grant = await this.resolveOne(url, runtime, type);
        return [url, grant?.url ?? null] as const;
      }),
    );
    return new Map(settled);
  }

  private resolveOne(
    url: string,
    runtime: StorageReadRuntime | null,
    type: StorageReadRequestType,
  ): Promise<ReadUrlGrant | null> {
    const cached = this.getCached(url, runtime, type);
    if (cached !== undefined) {
      return Promise.resolve({ url: cached });
    }

    const bucket = this.bucketFor(type, runtime);
    const existing = bucket.promiseByUrl.get(url);
    if (existing !== undefined) {
      return existing;
    }

    const promise = new Promise<ReadUrlGrant | null>((resolve) => {
      bucket.resolversByUrl.set(url, resolve);
    });
    bucket.promiseByUrl.set(url, promise);
    bucket.pending.add(url);

    this.scheduleFlush();

    return promise;
  }

  private bucketFor(
    type: StorageReadRequestType,
    runtime: StorageReadRuntime | null,
  ): BucketState {
    const key = bucketKey(type, runtime);
    let bucket = this.buckets.get(key);
    if (bucket === undefined) {
      bucket = {
        runtime,
        type,
        pending: new Set(),
        resolversByUrl: new Map(),
        promiseByUrl: new Map(),
      };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  private scheduleFlush(): void {
    if (this.isFlushing) {
      return;
    }

    if (this.totalPendingCount() >= MAX_READ_URL_BATCH_SIZE) {
      void this.flush();
      return;
    }

    this.firstEnqueueAt ??= Date.now();

    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
    }
    this.flushTimer = setTimeout(() => {
      void this.flush();
    }, READ_URL_FLUSH_DEBOUNCE_MS);

    this.maxWaitTimer ??= setTimeout(() => {
      void this.flush();
    }, READ_URL_FLUSH_MAX_WAIT_MS);
  }

  private clearTimers(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.maxWaitTimer !== null) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = null;
    }
    this.firstEnqueueAt = null;
  }

  private totalPendingCount(): number {
    let count = 0;
    for (const bucket of this.buckets.values()) {
      count += bucket.pending.size;
    }
    return count;
  }

  private hasPending(): boolean {
    return this.totalPendingCount() > 0;
  }

  private async flush(): Promise<void> {
    this.clearTimers();

    if (this.isFlushing || !this.hasPending()) {
      return;
    }

    this.isFlushing = true;
    try {
      for (const key of [...this.buckets.keys()]) {
        await this.flushBucket(key);
      }
    } finally {
      this.isFlushing = false;
      if (this.hasPending()) {
        this.scheduleFlush();
      }
    }
  }

  private async flushBucket(key: string): Promise<void> {
    const bucket = this.buckets.get(key);
    if (bucket === undefined || bucket.pending.size === 0) {
      return;
    }

    const batch = [...bucket.pending].slice(0, MAX_READ_URL_BATCH_SIZE);
    for (const url of batch) {
      bucket.pending.delete(url);
    }

    const data = await this.fetchOrNull(batch, bucket);
    if (this.settle(bucket, batch, data)) {
      this.deps.onGrantsCached(bucket.type);
    }

    if (bucket.pending.size === 0 && bucket.resolversByUrl.size === 0) {
      this.buckets.delete(key);
    }
  }

  /** A fetch that throws answers nothing, so the batch's readers get null instead of waiting forever. */
  private async fetchOrNull(
    batch: string[],
    bucket: BucketState,
  ): Promise<ReadUrlsResponse | null> {
    try {
      return await this.deps.fetchBatch(batch, bucket.runtime, bucket.type);
    } catch {
      return null;
    }
  }

  /** Resolves every reader of the batch and caches its grants; true when one was cached. */
  private settle(
    bucket: BucketState,
    batch: string[],
    data: ReadUrlsResponse | null,
  ): boolean {
    const cache = this.deps.getCache();
    let cachedAny = false;
    for (const url of batch) {
      const grant = toGrant(data?.resolved[url]);
      const resolve = bucket.resolversByUrl.get(url);
      bucket.resolversByUrl.delete(url);
      bucket.promiseByUrl.delete(url);
      if (grant !== null) {
        cachedAny =
          cache.set(grantKey(url, bucket.type, bucket.runtime), grant) || cachedAny;
      }
      resolve?.(grant);
    }
    return cachedAny;
  }
}
