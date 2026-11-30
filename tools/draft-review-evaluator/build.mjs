import { createHash } from "node:crypto";
import { extract } from "tar";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Public form-tools at 3cc24240406c638b12bb3d925861a0921ea8297e, built with its frozen lockfile.
const expected = "fe65fcdb0609ba04c7dfc6ab03cc7f973290aab137e1ed6166b026bc80838b2e";
const [archive, destination] = process.argv.slice(2);
if (!archive || !destination) throw new Error("Usage: node build.mjs <form-tools.tgz> <output.cjs>");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const bytes = await readFile(archive);
if (digest(bytes) !== expected) throw new Error("Unexpected form-tools artifact.");
const root = fileURLToPath(new URL("../../", import.meta.url));
const survey = JSON.parse(await readFile(join(root, "node_modules/survey-core/package.json"), "utf8"));
if (survey.version !== "3.2.5") throw new Error("The evaluator requires survey-core 3.2.5.");
const tmp = await mkdtemp(join(root, "node_modules/.review-build-"));
try {
  // Extract the same bytes that were verified; never resolve "latest" or fetch at startup.
  await extract({
    input: bytes,
    cwd: tmp,
    strict: true,
    filter: (path, entry) => entry.type === "File" &&
      /^package\/(?:LICENSE|package\.json|dist\/[a-z-]+\.js)$/.test(path),
  });
  const result = await build({
    entryPoints: [join(root, "tools/draft-review-evaluator/server.mjs")],
    alias: { "@endatix/form-tools": join(tmp, "package/dist/index.js") },
    bundle: true, platform: "node", target: "node22", format: "cjs",
    minify: true, legalComments: "eof", write: false,
    define: { SURVEY_CORE_VERSION: JSON.stringify(survey.version) },
  });
  const artifact = result.outputFiles[0].contents;
  await writeFile(resolve(destination), artifact);
  await writeFile(`${destination}.form-tools.LICENSE`, await readFile(join(tmp, "package/LICENSE")));
  process.stdout.write(JSON.stringify({ evaluatorDigest: digest(artifact), surveyCoreVersion: survey.version }) + "\n");
} finally {
  await rm(tmp, { recursive: true, force: true });
}
