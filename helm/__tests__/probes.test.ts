import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const helmDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const deployment = readFileSync(
  path.join(helmDir, "templates/deployment.yaml"),
  "utf8",
);

describe("helm probes", () => {
  test.each(["readinessProbe", "livenessProbe"])(
    "%s is an HTTP GET on the health route",
    (probe) => {
      // Assert
      expect(deployment).toMatch(
        new RegExp(`${probe}:\\s+httpGet:\\s+path: /api/health\\n`),
      );
    },
  );
});
