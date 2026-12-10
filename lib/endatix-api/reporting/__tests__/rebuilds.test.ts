import { describe, expect, it, vi } from "vitest";
import { ApiResult } from "../../shared/api-result";
import type { EndatixApi } from "../../endatix-api";
import { Reporting } from "../reporting";

function reportingWith(client: { get?: unknown; post?: unknown }) {
  return new Reporting(client as unknown as EndatixApi);
}

describe("Reporting rebuilds", () => {
  it("starts an ordinary rebuild with an empty body", async () => {
    const post = vi.fn().mockResolvedValue(ApiResult.success({}));

    await reportingWith({ post }).startRebuild("42");

    expect(post).toHaveBeenCalledWith("/forms/42/reporting/rebuilds", {});
  });

  it("starts a Full recompile as a replace", async () => {
    const post = vi.fn().mockResolvedValue(ApiResult.success({}));

    await reportingWith({ post }).startRebuild("42", { replace: true });

    expect(post).toHaveBeenCalledWith("/forms/42/reporting/rebuilds", {
      replace: true,
    });
  });

  it("reads the form's current rebuild", async () => {
    const get = vi.fn().mockResolvedValue(ApiResult.success({}));

    await reportingWith({ get }).getCurrentRebuild("42");

    expect(get).toHaveBeenCalledWith("/forms/42/reporting/rebuilds/current");
  });

  it("rejects a form id that is not an Endatix id, calling nothing", async () => {
    const post = vi.fn();
    const get = vi.fn();
    const reporting = reportingWith({ post, get });

    const started = await reporting.startRebuild("../x");
    const current = await reporting.getCurrentRebuild("../x");

    expect(started.success).toBe(false);
    expect(current.success).toBe(false);
    expect(post).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });
});
