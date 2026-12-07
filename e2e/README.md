# End-to-End Testing

This directory contains Playwright-based end-to-end tests for the Endatix Hub application.

## Test Structure

```
e2e/
├── pages/           # Page Object Model classes
├── tests/           # Test specifications
│   ├── smoke/       # Smoke tests for production monitoring
│   ├── embed/       # Embed form tests
│   ├── lists/       # Paged list paging (issue #1011)
│   └── contact/     # Feature-specific tests
├── utils/           # Test helper functions
└── README.md        # This file
```

## Nightly CI

The Endatix team runs the `chromium` project every night against Hub `main` on a throwaway stack, which is dropped when the job ends:

- a fresh PostgreSQL 16 database
- the API, built from [endatix/endatix](https://github.com/endatix/endatix) `main`, seeded with an e2e user and the sample forms
- this Hub, built with `pnpm build` and served with `pnpm start`, in the Playwright container that matches the locked `@playwright/test`
- private S3 content storage (RustFS) behind TLS at a named host, which the run passes to the specs as `E2E_STORAGE_HOST`

The API runs on `http://localhost:5000`, so the specs need no dev certificate. `E2E_EMAIL` and `E2E_PASSWORD` are generated per run.

The run sets `E2E_DISPOSABLE_STACK=1`. A spec that cannot pass on that stack yet calls `test.fixme(onDisposableStack, reason)` from `utils/disposable-stack.ts`, and the reason names the issue that tracks it. Local runs still run it.

## Running Tests

### All Tests (Excludes Smoke Tests)

```bash
cd hub
pnpm test:e2e
```

### Embed Tests Only

```bash
cd hub
pnpm test:e2e --grep "Embed Form"
```

### Agents

`pnpm test:e2e`, `test:e2e:ui`, `test:e2e:debug` and `test:e2e:smoke` run through `scripts/with-dev-cert.mjs`. That sets `NODE_EXTRA_CA_CERTS` to the .NET dev certificate for the child process, so Node trusts `https://localhost:5001` without `NODE_TLS_REJECT_UNAUTHORIZED`. `pnpm exec playwright` does not. pnpm appends flags such as `--grep` to the script. Do not add a second `--`: Playwright then treats `--grep` as a file name and reports no tests. `pnpm` keeps `--debug` for itself, so use `test:e2e:debug` instead of adding `--debug`. Playwright will not take `--ui` and `--debug` together.

```bash
cd hub
E2E_EMAIL="you@example.com" pnpm test:e2e --grep "On-behalf personalization" --workers=1
E2E_EMAIL="you@example.com" pnpm test:e2e:ui --grep "On-behalf personalization"
E2E_EMAIL="you@example.com" pnpm test:e2e:debug --grep "On-behalf personalization"
E2E_EMAIL="you@example.com" pnpm test:e2e --grep "All-questions personalization" --workers=1
```

The password is the macOS keychain item `endatix-hub-e2e`, account `e2e`, when `E2E_PASSWORD` is unset. Hub is `http://localhost:3000`. The API is WebHost on `https://localhost:5001` (`E2E_API_URL`, default `https://localhost:5001/api`).

**Share and iframe.** A `share` test opens `/share/{formId}?token=…` on the page. An `iframe` test opens WebHost `/dev/embed-host?view=bare` (`E2E_EMBED_HOST_URL`, default `http://localhost:5000`) and works inside `iframe[id^="edxf-{formId}"]`. The token is a share access token with `submit`, not the hex on-behalf token. Do not build an iframe around `/share`. Clicks stay inside `.sd-root-modern`. A query such as `?city=` is a share-URL check. The playground host does not forward it into the iframe. After the browser saves, read `GET /forms/{formId}/submissions/{submissionId}` and assert `jsonData` and `personalization`. Reference: `tests/screen-out/screen-out.spec.ts`, `tests/audience/personalization.spec.ts`, `tests/audience/all-questions-personalization.spec.ts`. Shared open helpers live in `utils/survey-surface.ts`.

**Form path.** A new Playwright form test calls these helpers. The suite still supplies its own definition and visibility.

| Helper                | Where                       | When to call it                                                                                                                                                                  |
| --------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publishE2eForm`      | `utils/form-api.ts`         | Create and publish the form. On a failed publish it keeps the form.                                                                                                              |
| `createOnBehalfShare` | `utils/on-behalf-share.ts`  | After publish, when the test opens an on-behalf submission with a share token. A failure keeps the form and rethrows. Screen-out (`seedScreenOutForm`) and upload-files call it. |
| `openSurvey`          | `utils/survey-surface.ts`   | Open share or iframe and wait for `.sd-root-modern`.                                                                                                                             |
| `questionInput`       | `utils/survey-surface.ts`   | Find one input in `.sd-root-modern` by question title.                                                                                                                           |
| `completeSurvey`      | `utils/survey-surface.ts`   | Click Complete inside `.sd-root-modern` and wait for thank-you.                                                                                                                  |
| `expectThankYou`      | `utils/survey-surface.ts`   | Assert thank-you and the already-completed copy.                                                                                                                                 |
| `runE2eForms`         | `utils/run-e2e-form.ts`     | Around the browser steps. Annotates each `formId`, deletes on success, and on failure or `E2E_KEEP_DATA=1` asks the release callback to keep the forms.                          |
| `releaseE2eForms`     | `utils/e2e-form-release.ts` | The release callback. Deletes, or leaves the forms and appends `{ formId, recordedAt }` to `e2e/.screen-out-kept.json`.                                                          |

```bash
cd hub
pnpm test:e2e --grep "Screen-out|On-behalf personalization|Upload files|All-questions personalization" --workers=1
```

Recorded on `07719b9c`: that command exited 1. Screen-out, on-behalf personalization, and all-questions personalization passed (13 tests). Upload files share timed out waiting for `POST /api/public/v0/storage/resize-image`. The unmodified upload spec times out the same way against this Hub. The upload spec needs content storage and `RESIZE_IMAGES=true`: without them the Hub never requests the resize.

**All-questions personalization.** `tests/audience/all-questions-personalization.spec.ts` seeds the all-questions definition and a three-person CSV (`e2e/fixtures/audience/all-questions-personalized-*`), private and one-per-user. Like screen-out and upload-files, it nests under `share` and `iframe` describes so each channel runs the full flow. Share opens `/share/{formId}/a/{token}`; iframe redeems via the API then opens the embed host with a Hub-minted share token. Between steps it asserts API state: link `issued`/`opened` (with `submissionId` / `openedAt`), submission `personalization`, `collectionStatus`, `isComplete`, and hex-token accept/reject. **Used** in the test name means `opened` plus `isComplete`. Run with `--workers=1` so it does not race other audience specs on the tenant match key.

**Stored images and rich labels.** These specs guard behaviour that jsdom cannot see:

| Spec | What it checks |
| --- | --- |
| `tests/forms/stored-rich-text-images.spec.ts` | Stored private images in a question title and choice labels, on the public form, Submission Details, Template preview, Hub edit, and token view and edit. Every storage read is held while the page lays out. No image is requested unsigned, each loads at a signed URL, and each box keeps its size and place once loaded. |
| `tests/forms/rich-text-theme-preview.spec.ts` | Rich text, data-list choices included, in the designer's Themes preview as in Preview. |
| `tests/submissions/rich-choice-labels.spec.ts` | HTML choice labels and image-only drag-categorize labels on Submission Details, and the PDF naming image-only labels by their alt text (`utils/pdf-text.ts` reads the PDF's text). |

They need a Hub with `ENDATIX_ENABLE_EXTENSIONS=true` (data lists and drag-categorize are extensions). The stored-image spec also needs private content storage at a named HTTPS host, because the Hub's rich text drops a localhost or IP image host. Set `E2E_STORAGE_HOST` to that host name; without it the spec skips. Images upload through the Hub's own upload grant, so the spec needs no storage credentials. For a local stack whose storage name no DNS knows, set `E2E_STORAGE_LOOPBACK=1` so Chromium resolves it to 127.0.0.1, and resolve it in the test process too (the `verify-endatix` run's `loopback-hosts.mjs` through `NODE_OPTIONS`).

## Audience fixtures

`fixtures/audience/generate.mjs` writes the generated audience fixtures from one spec with a seeded random source, so every run writes the same bytes:

| File                             | What it is                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| `demo/acme-demo.properties.json` | The seven demo Properties: text, number, boolean, date, date-time, single choice, multiple choice. |
| `demo/acme-demo.survey.json`     | A form with a Prefill for each Property, and a calculation (`{age} + 1`).                          |
| `demo/acme-demo.csv`             | 30 rows: 28 participants, a blank identifier (row 13) and a repeated identifier (row 21).          |
| `demo/acme-demo-update.csv`      | The 28 participants again, with changed values, empty cells and no `joined` column.                |
| `cedar-grove-pulse-5000.csv`     | The 5,000-row import sample. Its first 20 rows are `cedar-grove-pulse.csv`, which it only reads.   |

```bash
cd hub
node e2e/fixtures/audience/generate.mjs           # writes the files
node e2e/fixtures/audience/generate.mjs --check   # writes nothing; exits 1 when a file is out of date
```

Change a generated fixture in the spec inside `generate.mjs`, never by hand, then run it and commit the files it wrote. The unit test `__tests__/e2e-utils/audience-demo-fixtures.test.ts` runs `--check` and checks the demo layout on every PR, so a hand edit or a drifted spec fails CI. The other audience fixtures are written by hand.

**Demo the ACME set.** Create the Properties from `acme-demo.properties.json` on a form (match key: external id), paste `acme-demo.survey.json` into its JSON tab, then import the files on the Participants tab:

- **Every Property type and Prefill.** Each question is prefilled from one Property. `tags` is a `tags__` multiple-choice group and fills the tagbox.
- **Prefill from choice warning.** `ACME-VIP-0003` has the region `online`, which the radiogroup does not list. Load the participants in the designer, and the radiogroup's Prefill from warns.
- **Rejected rows.** `acme-demo.csv` imports 28 participants and rejects 2. Download the rejected rows from the result.
- **Search.** `VIP` narrows the participants to 8, `STD` to 20.
- **Overwrite rules.** Import `acme-demo-update.csv` next. With "Keep the current value" and "Leave them" it updates 18 participants and leaves 10 unchanged. With "Clear the value" and "Clear them" it updates 24: the 6 with empty `last_visit` and `region` cells lose those values, and the 24 with a `joined` value lose it. The last 4 have the same values and no `joined`, so neither rule changes them.

```bash
cd hub
E2E_EMAIL="you@example.com" pnpm test:e2e --grep "ACME demo Participant import" --workers=1
```

`tests/audience/demo-fixtures.spec.ts` runs the wizard's staged import through the API (start, chunks, Check, confirm), each test on a form of its own. A failure, or `E2E_KEEP_DATA=1`, keeps the form.

## Embed Tests

### Prerequisites

1. If you are running tests for the first time, install Playwright browsers: `pnpm exec playwright install`
2. Start the dev server: `pnpm dev` (runs on port 3000 by default). With a .NET SDK installed, the first run exports the local API's dev certificate.
3. Configure environment variables in `.env` file (see below)

### Environment Variables

Playwright loads environment variables from `.env` files. Create a `.env` file in the `hub/` directory with your test configuration:

```bash
# hub/.env (gitignored)
BASE_URL="http://localhost:3000"
# E2E_EMBED_HOST_URL=   # optional; see AGENTS.md → Embed SDK

# For smoke tests (production)
SMOKE_TEST_EMAIL="your-test-email@example.com"
SMOKE_TEST_PASSWORD="your-password"
SMOKE_TEST_BASE_URL="https://hub.endatix.com"
```

| Variable              | Description                                                           | Default                   |
| --------------------- | --------------------------------------------------------------------- | ------------------------- |
| `E2E_EMBED_HOST_URL`  | Optional. Host-page contract: [`AGENTS.md`](../AGENTS.md) → Embed SDK | unset                     |
| `BASE_URL`            | Base URL for the app                                                  | `http://localhost:3000`   |
| `SMOKE_TEST_EMAIL`    | Test account email for smoke tests                                    | -                         |
| `SMOKE_TEST_PASSWORD` | Test account password for smoke tests                                 | -                         |
| `SMOKE_TEST_BASE_URL` | Production URL for smoke tests                                        | `https://hub.endatix.com` |

### What Embed Tests Verify

Host page vs iframe document, playground env, and fill-mode: [`AGENTS.md`](../AGENTS.md) → Embed SDK.

- Survey questions render
- Navigation between pages works
- Complete button appears on the final page

`tests/embed/embed-form.spec.ts` and `tests/contact/contact-form.spec.ts` publish their own public form (`fixtures/redirect-form.json`, `fixtures/contact-form.json`) through `publishE2eForm` and delete it through `runE2eForms`. They need `E2E_EMAIL` and `E2E_PASSWORD` and skip without them.

## Paged List Tests

`tests/lists/list-paging.spec.ts` is the browser-level net for paging (endatix-hub#1011). For each
list it clicks **Go to next page**, checks the URL changed without a full reload, checks the pager did not move, then reloads
and checks the rows match a fresh server render of the same URL. That catches a grid stuck on page 1
and index-keyed rows whose cells keep page 1 values. A second test checks the users search box
keeps focus while the grid reloads.

```bash
# hub/.env (gitignored)
E2E_EMAIL="admin@example.com"       # falls back to SMOKE_TEST_EMAIL
E2E_PASSWORD="..."                  # falls back to SMOKE_TEST_PASSWORD
E2E_PAGING_FORM_ID=1480919870399840256   # a form with more than 10 submissions
```

Lists open with `pageSize=1`, so 2 rows per list are enough. A list with a single page is skipped
with a "seed at least 2 pages" note, not passed. Admin lists need a platform admin account.

Run: `pnpm test:e2e --grep "Paged lists"`.

## Screen-out

`tests/screen-out/screen-out.spec.ts` checks the customer age-gate path. `utils/screen-out-api.ts`
creates the form and the on-behalf submission. The browser only opens the share link or an iframe.

```bash
# hub/.env
E2E_EMAIL="admin@example.com"          # falls back to SMOKE_TEST_EMAIL
E2E_API_URL="https://localhost:5001/api"   # optional; falls back to ENDATIX_API_URL
# E2E_EMBED_HOST_URL=http://localhost:5000   # iframe path; HTTPS :5001 cannot load HTTP Hub embed.js
```

Keep the password out of `.env` when you can. Quote it if you must set `E2E_PASSWORD` there, because `#` starts a comment. On macOS the helper reads keychain service `endatix-hub-e2e`, account `e2e`, when `E2E_PASSWORD` is unset. Windows and Linux have no keychain lookup; set `E2E_PASSWORD` in the shell for that run.

```bash
# macOS only
security add-generic-password -U -a e2e -s endatix-hub-e2e -w
# type the password, then press Return
```

The API is WebHost (`dotnet run` in `oss/src/Endatix.WebHost`), `https://localhost:5001` and `http://localhost:5000`. Node does not trust its dev certificate, so `pnpm dev`, `dev:inspect`, `dev-https`, `run:standalone`, `test:e2e`, `test:e2e:ui`, `test:e2e:smoke` and `test:e2e:debug` run through `scripts/with-dev-cert.mjs` (the three dev scripts through `scripts/dev.mjs`, which uses the same `scripts/dev-cert.mjs`; `dev:embed` does not call the API and does not). It sets `NODE_EXTRA_CA_CERTS` to `~/.aspnet/https/aspnetapp.pem` for the child process only. Other invalid certificates are still rejected. When that file is missing and a .NET SDK is installed, the first run exports it, the way `next dev --experimental-https` creates its own certificate on demand:

```bash
pnpm test:e2e --grep "Screen-out" --workers=1
```

The export creates the folder and runs `dotnet dev-certs https -ep <path> --format PEM`: the public certificate only, no `-p`. After the .NET dev certificate is regenerated, export it again with `pnpm setup:dev`. The wrapper warns when the file is expired, holds a private key or has a `.key` file next to it (from an export with `--no-password`).

- The export runs `dotnet` from `DOTNET_ROOT` or the SDK installers' default folders (including Homebrew, Linuxbrew and `dotnet-install`), not from `PATH`. Set `DOTNET_ROOT` when the SDK lives elsewhere (for example mise, asdf, nix or a custom install).
- `ENDATIX_DEV_CERT_PATH` points at another file, for example the Windows file from WSL (`/mnt/c/Users/<you>/.aspnet/https/aspnetapp.pem`). Set it in the shell, not in `.env`: Node reads `NODE_EXTRA_CA_CERTS` before `.env` loads.
- An existing `NODE_EXTRA_CA_CERTS` (for example a corporate proxy CA) is kept: both certificates go into one temporary bundle.
- Without a .NET SDK, nothing is exported and nothing is printed, so a remote or `http` API needs nothing. When the caller already sets `NODE_EXTRA_CA_CERTS` (the SaaS AppHost does) or names its own file with `ENDATIX_DEV_CERT_PATH`, nothing is exported either.
- `pnpm dev-https`: Next replaces `NODE_EXTRA_CA_CERTS` for its server with its mkcert root CA. The wrapper asks Next's own mkcert helper for the certificate (created on first use, as `next dev` would) and passes it with a bundle of that CA and the dev certificate.
- Do not set `NODE_TLS_REJECT_UNAUTHORIZED`. A container that calls the host API mounts the PEM read-only and sets `NODE_EXTRA_CA_CERTS`; do not copy it into an image.

Share and iframe opens, the dev certificate, and the commands agents should run are under **Agents** above. Survey clicks stay inside `.sd-root-modern`.

### Names

Group by how the form is opened: `share` or `iframe`. The test name is the scenario, in this order:

`{visibility} {limit?} {respondent} {what changes}`

| Token      | Values                                                        | When to omit                                                                                            |
| ---------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| visibility | `public`, `private`                                           | Never. It is always part of the name.                                                                   |
| limit      | `one-per-user`                                                | When the form allows many submissions per person. Omission means many. Do not write "one-per-user off". |
| respondent | `logged-in-respondent`, `anonymous-user`, `with-access-token` | Never. These tests open a share link, so they are `with-access-token`.                                  |

`public` and `one-per-user` do not combine. A public form cannot limit to one submission per user.

```bash
pnpm test:e2e --grep "Screen-out"
pnpm exec playwright show-report
```

A green run is the Playwright summary and the HTML report. Each test annotates its `formId`, then
deletes the form. A failure leaves that form in Hub and appends `{ formId, recordedAt }` to
gitignored `e2e/.screen-out-kept.json`. Set `E2E_KEEP_DATA=1` to keep forms even when the test passes.

### API client

1. Now: `utils/screen-out-api.ts` imports `EndatixApi` from `hub/lib/endatix-api` and passes `baseUrl`
   plus the login token. Playwright loads `hub/tsconfig.json`, so the client's `@/` imports resolve.
   Do not import `hub/services/api.ts`. That module calls `getSession()` and `redirect()`.
2. Next: publish that client as the `endatix-api` npm package. E2e and other runners depend on the
   package instead of `hub/lib`.
3. Then a CLI on that package. Verification, scripts, and people call the same commands (`login`,
   create a form, on-behalf create, read `collectionStatus`). A CLI is deterministic and runs in CI.
   It is the better phase 2 than growing a second HTTP client.
4. Rebuild [endatix-mcp](https://github.com/endatix/endatix-mcp) as a thin tool layer on the package,
   only when an agent needs those commands. The repo last moved in June 2025. Its tools are form
   create/update and submission generate/get. JWT auth is marked unfinished. It has no on-behalf
   create and no collection status. Do not evolve that server first. It would fork the client again.

## Smoke Tests

### Purpose

Smoke tests are lightweight, fast tests that verify critical functionality is working in production. They run automatically on schedule or manually to detect issues early.

### Current Smoke Tests

- **Auth Smoke Test**: Validates authentication flow using individual page objects (sign-in → access protected resources → sign-out)

### Running Smoke Tests Locally

```bash
cd hub
pnpm test:e2e:smoke
```

Note: Ensure `SMOKE_TEST_EMAIL`, `SMOKE_TEST_PASSWORD`, and `SMOKE_TEST_BASE_URL` are set in your `.env` file (see Environment Variables section above).
