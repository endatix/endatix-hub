import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const helmDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const deployment = readFileSync(
  path.join(helmDir, "templates/deployment.yaml"),
  "utf8",
);

describe("helm writable paths on a read-only root filesystem", () => {
  test("the root filesystem stays read-only", () => {
    // Assert
    expect(deployment).toMatch(/readOnlyRootFilesystem: true/);
  });

  test("/tmp is an emptyDir", () => {
    // Assert
    expect(deployment).toMatch(/- name: tmp\s+mountPath: \/tmp/);
    expect(deployment).toMatch(/- name: tmp\s+emptyDir: \{\}/);
  });

  test("the Next.js cache directory is an emptyDir, so its prerender and image caches can be written", () => {
    // Assert
    expect(deployment).toMatch(
      /- name: next-cache\s+mountPath: \/app\/\.next\/cache/,
    );
    expect(deployment).toMatch(/- name: next-cache\s+emptyDir: \{\}/);
  });
});
