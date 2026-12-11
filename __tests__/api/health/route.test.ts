import { describe, expect, it } from "vitest";
import * as healthRoute from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("answers 200 with an ok status", async () => {
    // Act
    const response = healthRoute.GET();

    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("forbids caching the answer", () => {
    // Act
    const response = healthRoute.GET();

    // Assert
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("handles GET only, so Next.js answers other methods with 405", () => {
    // Act
    const handlers = Object.keys(healthRoute).filter((name) =>
      /^[A-Z]+$/.test(name),
    );

    // Assert
    expect(handlers).toEqual(["GET"]);
  });
});
