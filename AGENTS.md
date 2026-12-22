# Hub Agent Guidance

## Architecture

- Keep Hub features organized as vertical slices under `features/{feature}/{verb-noun}/`.
- Put reusable cross-feature utilities in `lib/`; keep feature-specific business logic inside the owning feature slice.
- Chrome shared by two or more slices of the same feature lives in `features/{feature}/ui/` (e.g. `platform-admin/ui/platform-admin-shell.tsx`, `tenant-access-fields.tsx` used by `create-tenant` and `update-tenant`). Do not park it in one slice and import across siblings, and do not invent a vague umbrella slice to hold it — a slice is one verb-noun action.
- Physical file kinds (`csv`, `xlsx`, `png`, …) live in [`lib/file-kinds/`](lib/file-kinds/) (server-safe catalog: extension, MIME, label, group). Render with `FileKindIcon` / `FileKindLabel` from [`components/common/file-kind-icon.tsx`](components/common/file-kind-icon.tsx). Feature code maps its vocabulary to `FileKindKey` and never returns a Lucide icon. Visual rules: DESIGN.md §5 File Type Marks. Placement: [`project-structure.md`](project-structure.md) “Where UI for a shared concept lives”.
- Reporting export wire keys (`csv`, `xlsx`, `codebook`, …) live in [`lib/endatix-api/reporting/reporting-export-wire.ts`](lib/endatix-api/reporting/reporting-export-wire.ts). Lookups are **exact** (no case-fold). Legacy downloads use the closed `BUILT_IN_EXPORT_FILE_KINDS` list (`csv` | `xlsx` | `json`), not `Extract<wire, FileKindKey>`.
- A form's Hub URLs that features link to across slices (Audience, a participant, Submission Details) come from `formRoutes` in [`lib/routes/form-routes.ts`](lib/routes/form-routes.ts), never a hand-built template string. It lives in `lib/` so a feature can link to another's page without importing it.
- Keep `app/` routing-focused. Data mutations should flow through server actions.
- Submission PDF: `features/pdf-export/`. Public token + Hub API routes both call `renderSubmissionPdf`. Bound by server env `PDF_RENDER_TIMEOUT_SECONDS` (default 40, never `NEXT_PUBLIC_`). Public failures: `/export-error?code=&ref=`.
- PDF matrix: ordinary matrices use `PdfMatrixTable` + `computeMatrixDataColumnWidth` (even A4 split, stacked fallback). For `matrixdynamic` with `transposeData: true`, `PdfTransposedMatrix` fits entries across horizontal panels. SurveyJS `visibleColumns` is page-specific: collect visible fields across pages in authored order, and check each cell's visibility. Read answers through `row.isEmpty` / `getCellByColumn`, never `question.value[row.value]`.
- PDF `<Text>`: `pdfPlainText` in [`lib/utils/pdf-plain-text.ts`](lib/utils/pdf-plain-text.ts) (lives in `lib/` so `lib/questions/*pdf-answer*` can import it). Not `sanitizeInline`. Hub UI labels: `htmlSanitizer.toPlainText` only.
- Hub telemetry: `features/telemetry/` — `TelemetrySdk` (`NodeSDK` + explicit `LoggerProvider`, not Azure `useAzureMonitor`). Env: `APPLICATIONINSIGHTS_CONNECTION_STRING`, `OTEL_EXPORTER_OTLP_*`, `OTEL_SDK_DISABLED`, `OTEL_SERVICE_NAME`. App logs: `TelemetryLogger`. Details: [`features/telemetry/README.md`](features/telemetry/README.md).
- Sticky chrome (submission details search + ToC): do not put `overflow-hidden` (or other overflow clip) on an ancestor of `position: sticky` — it creates a containing block and silently unpins the child.
- Submission label locale: one picker, the metadata card Language cell (`label-language.tsx`, DESIGN.md §6 “View choices vs edits”). Details page and `@header` do not share React context, so `SubmissionDetailsProvider` publishes `{ catalogLocales, displayCatalogLocale }` to `submission-display-locale.store.ts` while a model is loaded and clears it on unmount. The header derives one `pdfLocale` (multi-language surveys only) for Export PDF and the PDF share link. PDF locale query + policy live in `features/pdf-export/submission/pdf-locale.ts` (`PDF_LOCALE_PARAM`, `parsePdfLocaleQuery`, `resolvePdfLocale`): legacy `?defaultLocale=true` wins, unknown codes fall back to the survey default. Routes parse, they do not read locale params themselves.
- Share-link row: [`components/common/share-link-row.tsx`](components/common/share-link-row.tsx) (`ShareLinkRow`, `ShareLinkRowHeader`). Used by form Share and submission share-links — not a `features/share-links/` domain. See [`project-structure.md`](project-structure.md) “Where UI for a shared concept lives”.
- Sample forms the local API seeds: `oss/src/Endatix.Infrastructure/Data/SeedData/Forms/` (filename order). The age-gate screen-out survey is also [`lib/survey-features/screen-out/__tests__/fixtures/age-gate.json`](lib/survey-features/screen-out/__tests__/fixtures/age-gate.json), exercised by `age-gate.test.ts`. Under 18 hits a `screenout` trigger and `completedHtmlOnCondition`. 18 or older continues.

## Toolchain (Node & pnpm)

- **All pnpm config lives in [`pnpm-workspace.yaml`](pnpm-workspace.yaml)** - overrides, `allowBuilds`, supply-chain defaults. pnpm 11+ ignores `package.json#pnpm` and reads only auth keys from `.npmrc`, so a setting written there is dropped silently. Every override carries a one-line note saying which upgrade removes it; keep the note with the entry.
- **Dependency changes go through [`review-dependency`](.agents/skills/review-dependency/SKILL.md)** (`node scripts/review-dependency.mjs pr|advisory|pkg|overrides`): Dependabot PRs, CVE fixes, and override cleanup. An override is the last resort after `pnpm update`, a direct bump and a parent bump; new ones are scoped to the vulnerable versions on one major (`"pkg@>=3.0.0 <3.3.19": ^3.3.19`), never a bare cross-major `pkg: ^x`.
- Never add a `packageManager` field (Corepack cannot run pnpm 12) and never set `sharedWorkspaceLockfile` (breaks pnpm 10's hoisted linker). `__tests__/pnpm-toolchain.test.ts` pins both, plus the version pinned in the Dockerfile and [`.github/actions/setup-node-pnpm`](.github/actions/setup-node-pnpm/action.yml) - bump pnpm in those two files only.
- CI installs with `pnpm ci` through that composite action, which fails the job on unrecognized workspace keys. Do not inline `pnpm/action-setup` in a new workflow.
- **[`.nvmrc`](.nvmrc) is the only place the Node version is written.** CI reads it via `node-version-file`, the Dockerfile repeats just the major, and `engines.node` is the supported range (LTS lines only - 22 and 24; `lib/hosting/check-node-version.ts` warns at startup when the host is outside it). To move Node, edit `.nvmrc` and, only when the supported _range_ changes, `engines.node` + the Dockerfile major. `__tests__/pnpm-toolchain.test.ts` fails on any drift, and [`dependabot.yml`](.github/dependabot.yml) is told not to raise the image major on its own.
- `engines.pnpm` deliberately has a gap (`>=10.34.5 <11.0.0 || >=11.11.0 <13.0.0`): pnpm below 10.34.5 and 11.0.0-11.10.x leak env secrets via `pnpm-workspace.yaml` proxy settings (GHSA-vx52-2968-3vc6). Never flatten it into a single range - the toolchain test asserts the vulnerable versions stay excluded.

## SurveyJS domain

Prefer vendor types from `survey-core` / `survey-creator-core`. Closed Hub unions for vendor `string`s: [`lib/survey-js/`](lib/survey-js/) (`FORM_DIAGNOSTICS_PLUGIN_NAME` is `ENDATIX_CREATOR_TAB.diagnostics`). Placement: [`project-structure.md`](project-structure.md) `lib/survey-js`.

- Preview id is `preview`; Creator still emits `test` — `canonicalizeCreatorTabId`, never a raw compare.
- `?tab=` map: `creator/tab-url.ts`. Sync with [`useCreatorTabUrl`](lib/survey-features/survey-design/ui/use-creator-tab-url.ts) (`history.replaceState`). Lists keep `useUrlSearchParamsUpdater` so they refetch (h939). It runs before the hooks declared after it, so a deep link activates the plugin before they subscribe — wire tab work from `creator.activeTab` at mount too, never from `activate`/`onActiveTabChanged` alone.
- Canvas JSON: [`useLoadedSurvey`](lib/survey-features/survey-design/ui/use-loaded-survey.ts) for a form (loads only a new `loaded` object, never a page refresh; it leaves the JSON tab first, where `creator.JSON =` does nothing) and [`useCreatorJson`](lib/survey-features/survey-design/ui/use-creator-json.ts) for a template — never `creator.JSON =` in a slice. Compare with `SAME_DEFINITION` in that file (`Helpers.checkIfValuesEqual`, not `isTwoValueEquals`). Flags are pinned in `use-creator-json.test.ts`. Both bind the Creator's [`DefinitionSource`](lib/survey-features/survey-design/definition-source.ts); Save goes through `useJsonEditor`'s `prepareSave`, which calls `DefinitionSource.prepare` so the revalidated echo of a template's Save never reloads the Creator. A form's Save writes its draft through [`useFormDraft`](features/forms/edit-draft/use-form-draft.ts), which changes the survey and the draft's Version together. Diagnostics' image conversion wraps it, never the reverse.
- Theme hydration: `hydrateThemeTab` in [`use-theme-management.hook.ts`](features/themes/manage-theme-editor/use-theme-management.hook.ts). Hub dirty is `isThemeDirty`; Creator's save signal is `hasPendingThemeChanges` — do not clear the latter while the former is true. `creator.theme =` (`applyTheme`) skips the Theme tab plugin while that tab is active, so a theme that resolves after the tab opened must go in via `themeEditor.themeModel.setTheme`, inside `hydrateThemeTab`.
- Theme Editor `themeName` is lazy-paged: [`bind-theme-catalog-lazy-choices.ts`](features/themes/manage-theme-editor/bind-theme-catalog-lazy-choices.ts). Never drain the catalog at Creator init — the assigned theme is `GET /themes/{id}`. A loaded page only _registers_ themes (`addTheme`); re-applying the assigned one would discard the edits in progress. The last page must report the item count accumulated so far, or the chooser keeps a "Loading…" row. Chooser search stays off until `GET /themes` accepts a name filter. `activate()` rebuilds `propertyGrid.survey` every time, so a binding must supersede the previous one instead of stacking wrappers on the long-lived plugin.
- SurveyJS lazy-dropdown quirks are shared, not per-feature: skip/take math in [`choices-lazy-load-page.ts`](lib/survey-features/infrastructure/choices-lazy-load-page.ts), `DropdownListModel` internals (dedupe, buffer reset, loading-row observer) in [`choices-lazy-load-dropdown.ts`](lib/survey-features/infrastructure/choices-lazy-load-dropdown.ts). `setItems` **appends**, so dedupe before handing it a page. Poke vendor privates only from those two files, [`json-download-menu.ts`](lib/survey-features/json-editor/json-download-menu.ts) (swaps the JSON tab's `svc-json-export` toolbar action for a menu), and [`preview-as-none.ts`](lib/personalization/authoring/preview-as-none.ts) (overrides the Preview view model's private `updateVariablePresetActions` to add None, inserts Find participant into its `pages` toolbar, and wraps the Preview plugin's `activate`, because `updateLocalizedStrings` rebuilds the open tab without a tab change), and [`always-rerun.ts`](lib/survey-features/any-answered/infrastructure/always-rerun.ts) (wraps `FunctionOperand.prototype.hasFunction` so `anyAnsweredByPrefix` reruns on every value change; its tests in `variable-prefix.test.ts` fail when survey-core changes how it skips expressions). The guarded recorder callback in [`capture.ts`](packages/survey-journal/capture.ts) is also an upgrade seam, and so is [`undo-steps.ts`](packages/survey-journal/undo-steps.ts) (wraps the undo manager's `changesFinishedCallback` and the controller's `updateSurvey`, because Creator notifies an undo step's actions last to first). [`use-loaded-survey.ts`](lib/survey-features/survey-design/ui/use-loaded-survey.ts) takes the JSON tab plugin's `model` away to close the tab without applying its text. Verify the recorder seams with the real recorder tests under `packages/survey-journal/__tests__/` when upgrading SurveyJS. These eight files are the upgrade checklist for `scripts/upgrade-surveyjs.mjs`.
- JSON editors use Monaco, loaded only through [`load-monaco.ts`](lib/monaco/load-monaco.ts) (async chunks from the Hub's build, never a CDN). Never `await` it before `new SurveyCreator`: [`bindMonacoJsonTab`](lib/survey-features/json-editor/monaco-json-tab.ts) picks the JSON tab's editor when the tab first opens, holds the switch while Monaco loads, and falls back to Creator's textarea. Nothing may call `creator.getPlugin("json")` before the JSON tab first opens: that builds Creator's stock plugin, whose edits Save does not see. Its plugins and models ([`hub-json-editor-models.ts`](lib/survey-features/json-editor/hub-json-editor-models.ts)) override Creator's protected `onTextChanged` and `getEditorOptions`; check both files on a SurveyJS upgrade too. Monaco has one theme per page, so every editor takes it from the Hub theme (`monacoThemeName`).
- Tab presence: `creator.tabs`. Never `creator.getPlugin(id)` (answers for hidden tabs and instantiates the plugin).
- Product allowlists stay in the owning feature.

## Configuration: public values are request-time

The Hub promotes one image across environments, so nothing public may be baked at build. Next
inlines any `NEXT_PUBLIC_`-prefixed literal in a client-reachable module at bundle time — the
prefix, not `"use client"`, is what decides.

- **Prefix by owner, not “this is Hub”.** `ENDATIX_*` is Endatix API / product identity
  (extensions, SurveyJS licence we ship, submitter copy, Hub debug). Third-party or Hub
  subsystems use a domain stem: `POSTHOG_*`, `STORAGE_*`, `AUTH_*`, `FLAG_*`, `SLACK_*`,
  `OTEL_*`, `MAINTENANCE_*`. Public vs secret is **which module reads the var**
  (`readPublicEndatixEnv` / `ClientEndatixConfig` vs server-only), not the letters `ENDATIX_`.
- **Never add a `NEXT_PUBLIC_*` value or reach for `--build-arg`.** Public runtime values reach
  the browser through the request-time projection. Replacing a licence key must be a config
  change, never a rebuild. `features/config/__tests__/no-build-time-client-config.test.ts`
  fails on any new `NEXT_PUBLIC_` read outside its allowlist. The only allowed build-time
  public name is `NEXT_PUBLIC_BASE_PATH` (see below).
- Read config with `await getClientEndatixConfig()` from `@/features/config/server` (Server
  Components), `getBrowserEndatixConfig()` (browser, non-React SurveyJS handlers), or
  `getIsomorphicEndatixConfig()` (either side; omits `apiBaseUrl` / `extensionsEnabled`). Keep
  `@/features/config` config-safe for `next.config.ts` (no `@/` imports in that graph — Next
  rewrites them as `./…` next to the importer; use relative paths like `endatix-config.ts`). Anything
  needing `next/server` goes in the server barrel.
- **Adding a public value:** field on `ClientEndatixConfig`, default in
  `EMPTY_CLIENT_ENDATIX_CONFIG` plus pass-through in `toClientEndatixConfig`. Wire it in
  `readPublicEndatixEnv()` with an owner-stem name (`ENDATIX_*` only when it is Endatix-product;
  PostHog uses `POSTHOG_PROJECT_TOKEN` / `POSTHOG_HOST` / `POSTHOG_UI_HOST`). It is then
  serialised into the HTML of every page mounting `AppProvider`, anonymous form layouts
  included — `AssertNoSecretsInClientConfig` only backstops a few known secret names.
- **A secret a client component needs is scoped to its routes**, not added to the projection:
  `getSurveyLicenseKey()` + `SurveyLicenseProvider`, mounted only on SurveyJS routes, never on
  `(main)`.
- Deprecated `NEXT_PUBLIC_*` names still fold into `ENDATIX_*` at boot via `applyLegacyPublicEnv()`,
  except the PostHog aliases (`NEXT_PUBLIC_POSTHOG_*`) which were removed — use
  `POSTHOG_PROJECT_TOKEN`, `POSTHOG_HOST`, and `POSTHOG_UI_HOST` (PostHog’s Next.js docs names
  without the `NEXT_PUBLIC_` prefix). Never restore `NEXT_PUBLIC_` for PostHog.
  Retiring an env name means adding it to the scan in
  [`lib/feature-flags/__tests__/flag-env-contract.test.ts`](lib/feature-flags/__tests__/flag-env-contract.test.ts);
  that guard keeps a dead name out of source, so individual tests need no legacy assertions.
  Never import `legacy-public-env.server.ts` from a client component.
- **Feature flags** (server only): evaluate after `connection()` so values are not baked at
  `next build`. Pattern: [`lib/feature-flags/utils.ts`](lib/feature-flags/utils.ts) `flag()`.
  Do not call `getFactory()` at module load. First `getFactory()` freezes PostHog vs env
  for the process (config is 12-factor; restart to switch). PostHog:
  `FLAG_PROVIDER=posthog` **and** `POSTHOG_PROJECT_TOKEN`; else `FLAG_*` / `defaultValue`.
  Adapter is `createPostHogAdapter` (callable / `.payload`), not `isFeatureEnabled`.
  Do not set `POSTHOG_SECRET_KEY` on SWA. Never `NEXT_PUBLIC_POSTHOG_*`. Product flags live
  here, not `features/analytics/posthog`. Admin → Environment shows the resolved provider.
  `flags` / `flags/next` types: Hub `types/flags-sdk.d.ts`. The npm package only lists
  types in `typesVersions`, which `moduleResolution: bundler` skips ([vercel/flags](https://github.com/vercel/flags)
  `packages/flags/package.json`). Remove the shim when `exports` includes a `types` condition.
- Only `basePath` stays build-time (`NEXT_PUBLIC_BASE_PATH` in `lib/hosting/base-path.ts`): no
  runtime equivalent, so the published image serves at `/` whatever the operator sets. Subfolder
  hosting needs per-origin hosting or a self-build.

## Server Actions

- Server action files must use `"use server"` and return `Result<T>` for operation outcomes (default). Use `ServerActionState` only for FormData / `useActionState` flows that need Zod field-level errors.
- Type `ServerActionState<T>` from the posted form shape (same keys as the Zod schema). Field errors live on `errors` (`DeepFieldErrors<T>`). Show them with `firstFieldError(errors, "name")`.
- Zod field failures: `ServerActionState.fromZodError` — no `message` when every issue has a path. Bind **every** schema path in the UI. Toast helpers that skip when `errors` is set are correct; silent UI means a field was not bound.
- API / catalog / flag failures in FormData actions: `toResult` then `ServerActionState.fromFailure(result, rawData)` (or a domain `string`). That sets `message` and does **not** set `errors`, so toasts fire.
- Do not hand-build `z.ZodIssue[]` / `new z.ZodError(issues)`. Put extra rules on the schema with `.superRefine` (`ctx.addIssue`). Do not `ApiResult.isSuccess` then `toResult` only on failure — always `toResult` first.
- Keep actions thin: authenticate, authorize, call the API or use case, revalidate paths when needed, and return a typed result.
- **Permissions use the auth service, not a feature wrapper.** `requireAllPermissions([Access.Hub, …])` when every grant is required and a miss redirects (pages and actions). `requirePermission` for a single grant. `checkPermission` / `checkAllPermissions` when a miss must not redirect: hide a control, or return `apiResponses.forbidden` from a route handler (`app/api/hub/v0/storage/read-urls/route.ts`). Do not add `checkAppPermissions` or a per-slice auth facade that only forwards those calls. Hub still checks even when the API does — forwarding the session token is not a gate.
- **A feature helper is for the flag and the API client, and it calls `requireAllPermissions`.** Use one when several server entries share a flag (`requireAudienceApi(permission)` in `features/audience/shared/`, `requireTenantManagement`). Pass the extra permission in; do not also fold in a non-redirecting capability. A page that also needs capabilities takes the checks from the same authorization pass (`requireAudienceAccess` returns `{ api, checkPermission, checkAllPermissions, checkAnyPermission }`) and asks for them itself, rather than calling `auth()` + `authorization()` a second time.
- **Hide every control whose action would redirect.** A page gated on a read grant (`forms.view`) must `checkPermission` each write grant its controls need (`forms.edit`) and leave those controls out — the button, the row actions column and the overlay. An action that redirects inside a client transition replaces the panel with the unauthorized page. Reference: `canEdit` on `app/(main)/forms/[formId]/audience/page.tsx`. One action may inline the same three lines (`prepare-reporting-export.action.ts`). The flag off returns `Result.error("<Feature> is not enabled for this environment.")`. A hidden button is not a gate.
- **Review rules.** A reviewer also checks [CONTRIBUTING.md → Review rules](CONTRIBUTING.md#review-rules): a control has the permission its API endpoint checks, and a pending action disables its trigger, with Cancel and Discard proven by a test.
- **A section whose read needs more than the page's own permission loads only with that grant.** Check the grant with the page's `checkPermission`, and without it skip the loader: the section's data stays `null` and the section is left out, with no error. Do not call the read and let it fail. Reference: Audience coverage on `app/(main)/forms/[formId]/audience/page.tsx`, read with `forms.edit` on a `forms.view` page (`canEdit`).
- For Endatix API calls returning `ApiResult<T>`, **always** map with `toResult(...)` from `lib/result/map-api-result-to-result`. Do **not** hand-write `if (!apiResult.success) return Result.error(apiResult.error.message)`. Existing `mapToResult(...)` is equivalent; prefer `toResult(...)` for new/touched code.
- Pass `fallbackMessage`, `logMessage`, and `loggerName` so unexpected failures log via `TelemetryLogger` while expected 403/404/validation stay user-facing without noisy logs.
- When the action result type differs from the API payload (e.g. `Result<void>` after PATCH that returns settings), use `mapData` (e.g. `mapData: () => undefined`). Alternatively keep success local and map only the failure branch with `toResult`.
- Call `revalidatePath` / `revalidateTag` only after `Result.isSuccess(result)`.
- Some OSS payloads carry a `{ success, message }` envelope (`RegisterResponse`, `ActivateInviteResponse`, `UserOperationResponse`): a 200 does not mean the operation succeeded. `toResult` handles this for you — a body with `success: false` **and** a string `message` becomes a validation error carrying that message. Do not re-check the flag at the call site, and do not name an unrelated payload field `success` unless the envelope semantics apply.

## Freshness: reading again instead of push

The Hub has no push channel (no websockets or SignalR). Data is only as fresh as its last read, so freshness comes from reading again at moments of attention. Do not add polling to get it. The exceptions are server jobs the user started and is waiting for: the designer reads its own publication every 2 s until it has ended or the designer closes (`features/forms/publish-form/publish-draft.ts`), and the Audience import reads its own import every 2 s in its open panel while it checks or writes, paused while the tab is hidden, and never reads `GET jobs/{id}` (`features/audience/import-csv/use-audience-import.hook.ts`, project-structure.md "Audience").

- **Navigation:** a server page reads on every request. That covers pages.
- **After a write:** the action revalidates (`revalidatePath`) and the client calls `router.refresh()` (`useAudienceMutation`).
- **Opening an overlay on data loaded earlier** (a list row's sheet or details panel): read the record again on open with `useFreshRecord(snapshot, id, readAction)` (`lib/utils/hooks/`). Render the snapshot at once, skeleton only the volatile facts while `refreshing`, and keep the snapshot if the read fails. UX rules: `DESIGN.md` §6 "Fresh facts in a preview". Reference: `features/forms/ui/form-sheet.tsx` + `getFormAction`.
- **One request per page, many readers:** when a header slot, `generateMetadata` and the page body all need the same record, share one `cache()`d getter and map it per caller with `toResult`. Reference: `getWorkspaceForm` / `loadWorkspaceForm` in `features/forms/form-workspace/load-workspace-form.server.ts`. Do not write a second loader per feature for the same GET.

Client reads go through a `"use server"` read action. It gates like any action (`requireHubAccess` or the feature helper), maps with `toResult` (logger options, no `console`) and returns `Result<T>`. Call it from an effect or an event, never during render. Pass the imported action as the reader, not an inline lambda, because the hook depends on it. Do not cache volatile reads. Caching is for slow, stable lookups (third-party evidence: `signup-visitor-section.tsx`).

## Endatix IDs

- Treat C# `long` IDs from Endatix entities as strings in Hub types and UI state. The API serializes these IDs as strings to avoid JavaScript number precision loss.
- Do not coerce Endatix IDs through `Number(...)`, `parseInt(...)`, or numeric Zod schemas. Keep values as strings from API DTOs through server actions and route/query params.
- Before using an Endatix ID in an API path, server action payload, or security-sensitive lookup, validate it with `validateEndatixId(...)` or `createEndatixIdSchema(...)` from `lib/utils/type-validators.ts` to reduce attack surface.
- A tenant's public id is `shortUrl` (opaque, API-generated, immutable). Never name it `slug` in Hub DTOs or state, and never send it on create — only Next route folders keep `[tenantSlug]`.
- Public GET JSON still uses `slug` (`PublicTenantModel.Slug` on the API). Map to `shortUrl` in `lib/endatix-api/public-tenants`. Register body keeps `tenantSlug` (OSS `RegisterCommand`). Worked example: `features/tenants/public-tenant/`.

## Product name and links

- Never hard-code "Endatix", an endatix.com link, or a github.com/endatix link in UI text: take it from the brand. The lint ratchet and its shrink-only baseline are described in [`lib/branding/README.md`](lib/branding/README.md) (Copy).

## Auth pages (`app/(auth)`)

- Compose every `(auth)` screen from `AuthLogo` + `AuthStatus` (`features/auth/ui/`). Never re-inline the light/dark `<Image>` wordmark pair, and never hand-roll a status heading with its own icon and colours.
- `AuthStatus` tones are `success` / `error` / `warning` / `pending` / `prompt` (`prompt` = a question, so no glyph). Use the semantic tokens it carries (`text-success`, `bg-warning/10`, `text-destructive`) — no raw `text-green-500` / `text-red-500`.
- Never branch on message text to pick a colour; carry the outcome as a tone (see `app/(auth)/account-verification/page.tsx`).
- Unauthenticated `/t/{shortUrl}/signin` and `/register` are auth routes (`isTenantPublicAuthPath` in `auth-constants.ts`) so the proxy does not bounce them to global `/signin`. Failure states come from `features/tenants/public-tenant/ui/`, not bare `<p>` text.
- `auth-constants.ts` stays free of NextAuth imports (the proxy and client components import it), which is why `ENDATIX_AUTH_PROVIDER_ID` lives there rather than beside the provider class.

## Assume tenant (support)

- Support session only: `POST /auth/assume-tenant` `{ tenantId }` then `POST /auth/exit-assume`. Both return new access+refresh tokens. Swap cookies with `replaceSessionTokens` (`server-only`; never `"use server"` — that would let the client set arbitrary tokens).
- JWT `act` + `tid` means assumed (`readAssumeSession`). Confirm before assume. Success lands on `/forms`; exit on `/admin/tenants`. Enter with `requireTenantManagement`; exit with the current session token (`readAssumeSession`) so a flag/role change cannot strand the operator. Worked example: `features/platform-admin/assume-tenant/`.
- The sticky banner is `SupportAccessBannerSlot`, mounted by `(main)/layout.tsx` and living in the slice (see project-structure.md "Layout and parallel-route slots"). It decides _whether_ to render synchronously from the JWT and streams only the tenant **name**, with the unnamed banner as the `Suspense` fallback: an `await` in the layout blocks every route under it, and a `null` fallback would make the sticky banner pop in and shift the page.
- A swap that already wrote the session cookie must report success. Invalidating the authorization cache is a best-effort follow-up — log it and continue, never fold it into the same `try` as `unstable_update`, or a cache error strands the operator in the old context with a false failure.
- Both actions return `Result` and only _return_ on failure (success `redirect()`s). Callers must consume that value — the assume dialog and the exit button both `useTransition` + toast.

## Paged list sort and calendar From/To

**Reference implementation: `lib/endatix-api/themes/` (+ `lib/endatix-api/__tests__/themes/themes.test.ts`).** Copy that shape for every new paged list client; there is exactly one right answer per bullet below.

- Compose list/export request DTOs from `lib/endatix-api/shared` types: `IPagedRequest`, `SortRequest<TFields>`, `DateRangeFilter<"created">` / `AuditDateFilters` (and other stems). Do **not** hand-copy `createdFrom`/`sortDir` fields onto every interface.
- Parse and append via `lib/endatix-api/shared/list-query.ts` (`parseCalendarDateYmd`, `parseSortBy`/`parseSortDir`, `pickDateRangeFilters`, `appendSortParams`, `appendDateRangeFilters`). Feature URL glue stays in `features/`; raw URL state may keep `string` until parse.
- Sort allowlists use property names (`createdAt`); date stems use bare verbs (`"created"` → `createdFrom`/`createdTo`). Keep those namespaces distinct.
- Wire stays flat (`createdFrom`/`createdTo`). OSS Core uses `UtcDateTimeRange` only after API parse — do not nest Hub query objects to mirror that struct.
- These helpers live in the `lib/endatix-api` package candidate (future `@endatix/api-client`); do not import `@/features` or Next into that folder.

### The one list-client shape

1. **Export a pure `buildList<Entity>Endpoint(request)`** next to the class. It builds a `URLSearchParams` with `appendPagingQueryParams(params, request, { page: 1, pageSize: N })` → `appendSortParams` → `appendDateRangeFilters(params, request, ["created", "modified"])` → `appendQueryParam` for entity-specific filters, and returns `buildEndpointWithQuery(BASE, params)`. Assert the query contract against this function in tests — no `EndatixApi` instance needed. Do **not** hand-build `new URLSearchParams()` + `params.set(...)` inside `list()`.
2. **`list()` returns one page**, not a flat array: `Promise<ApiResult<NormalizedPagedResponse<T>>>` via `normalizePagedResponse(response.data)` (`shared/paged-response.ts`). That preserves `page`/`totalRecords`/`totalPages` for `PagedTableFooter` and adds `hasNextPage`. Never drop the envelope on the floor — a `list()` that returns `T[]` cannot render paging.
3. **Draining every page is a separate, named method** (`Themes.listAll`) and a last resort, for a UI with no paging affordance at all. A Creator dropdown is not one — page it with SurveyJS lazy load over `list()`, as the Theme Editor chooser does. `listAll` omits `page` from its request type, loops from page 1, stops on `!hasNextPage`, and is bounded by a `LIST_ALL_MAX_PAGES` constant so a server that misreports `totalPages` cannot loop forever. Do **not** bolt "start at `request.page` and drain to the end" onto `list()` — that reads as paging but returns `[]` for any `page > 1` before the first response arrives.
4. **Boolean filter sugar maps to the wire filter in the builder**, not at every call site (`unassignedOnly: true` → `filter=folderId:null`). Call sites pass the intent; the builder owns the encoding.
5. **Validate path ids with `validateEndatixId(...)` and return `ApiResult.validationError(...)`** before touching the network (see `Themes.partialUpdate` / `Themes.delete`).
6. **Server actions map with `toResult(...)`**, never a hand-written `if (ApiResult.isError(...)) return Result.error(...)` — see "Server Actions" above. `features/themes/*/*.action.ts` are the worked examples.

Known deviations, to be migrated when next touched (do not copy them): `Forms.list` / `Users.list` return the raw `PagedResponse<T>` without `normalizePagedResponse`; `FormTemplates.list` is a drain that has not yet been renamed to `listAll`; `listPlatformAdminUsers` still throws `DataLoadError` instead of returning `Result` (`listPlatformTenants` was migrated — follow that one).

## Server Pages

- Keep `app/` pages mostly orchestration-focused: parse route/search params, start independent data work early, and pass typed data into UI components.
- Resolve a ternary into a named local before JSX. Pass `currentUserId={currentUserId}`, not `condition ? a : b` inside the prop list. Same work on a Server Component; the name is what you inspect when a prop is wrong. Reference: `app/(main)/admin/platform-admins/page.tsx`.
- Prefer streaming slow, independent page sections with `Suspense` boundaries instead of blocking the whole route when partial rendering improves UX.
- For streamed sections, pass stable promises into the section and unwrap them with React `use()` in the receiving component when that keeps the route file thin. Key the `Suspense` boundary with the parsed list query so a new filter/search does not keep the previous `use(promise)` result.
- Use `Promise.all` for independent data dependencies. Await sequentially only when a later call depends on an earlier result.
- For server page calls to the Endatix API, convert `ApiResult<T>` with `toResult(...)` so unexpected operational failures are logged consistently and expected invalid/not-found states can map to page-specific fallback UI.

### Page-load outcomes (composed GET loaders)

**Single-Result lists** (one `toResult`, no post-fetch redirect): thin route + promise + client `use()`. Reference `app/(main)/data-lists/page.tsx` + `features/data-lists/view-lists/`, and `app/(main)/admin/tenants/page.tsx` + `features/platform-admin/list-tenants/`. Return `Result<T>` from the loader; unwrap with `HubPageLoadError` / `ResultLoadErrorView` — do not throw `DataLoadError` into `error.tsx`.

**Composed list loads** (two+ GET Results, identity 404 vs load chrome, and/or a redirect that needs the API response): do **not** pile fetch + mapping + chrome into `app/.../page.tsx`. Use a slice-local **page-load outcome**:

1. Pure `resolve*PageLoad(...)` returns a discriminated union (`ready` / `error` / `notFound` / `redirect`) — no React, no Next `redirect`.
2. Thin `*.server.ts` loader does `Promise.all` + `toResult`, then calls the resolver.
3. Server Component section matches on `kind` → `HubPageLoadError` / not-found chrome / `redirect(href)` / success UI.

Keep post-fetch `redirect()` in that Server Component — do not stream the outcome through a client `use()` wrapper. Pre-fetch URL canonicalization (parse-only) can stay in the route file.

**Compose, don’t explode:** success view models take `PagedResponse<T>` + existing URL state (+ a few scalars). Do **not** re-list `page` / `pageSize` / every `*From`/`*To` stem as constructor args — those already live on the envelope and URL state (same idea as `ListSubmissionsRequest` composing `IPagedRequest` + `AuditDateFilters`). Wire stays flat; nest only at a UI adapter (e.g. date-filter chrome).

**Pre-fetch canonical URL:** `isCanonical*(rawSearchParams, parsedState) → boolean`. Do not hand-build a raw/parsed date bag at the route.

**Reference (first of its kind):** `features/submissions/list-submissions/` (`types.ts` view model, resolver, server loader, section) + `isCanonicalSubmissionListUrl(raw, parsed)` in `list-submission-query/`. Do **not** extract a shared `lib/page-load` type until a second page copies this shape. Analyze all references to identify further opportunities for optimization like better patterns, utils and abstractions

### Loaded list vs failed list

A list on a view model that can fail while the rest of the payload succeeds is `T[] | undefined`. Keep `ApiResult` on the API client and map it once in the loader.

- `undefined` — the request failed. That is not “there are none.”
- `[]` — the request succeeded and the list is empty.

Do not add a sibling `*Loaded` flag, and do not store a second mapped copy of the same list. Those two fields drift. Derive a narrower shape at the one consumer that needs it.

A component that only renders rows may take `folders ?? []` at that call. Do not write the `[]` back onto the view model. A control that branches on “no items” (create form, assistant folder gate) must receive `undefined` and load or wait itself. Reference: `FormsHeaderData.folders`. `SidebarNav` already treats a missing `initialFolders` as “fetch,” and `[]` as “loaded empty.”

## Table filter state (client)

- One debounced field (a search box): `useListUrlState()` (`components/table`).
- One list page → one `useListUrlState()` call in a **client shell** that keeps the toolbar mounted and keys `Suspense` around the table only. Toolbar and table take props from that shell — do not call the hook in both. Pass `listKey` (and the list promise) from the RSC so Suspense remounts with the matching payload. Reference: `features/platform-admin/list-tenants/ui/tenants-list.tsx`.
- **Two or more** debounced fields on the same table (search + a free-text filter, etc.): `useTableFiltersUrlState(keys)` (`components/table`), not one `useListUrlState` / `useUrlSearchParamsUpdater` call per field. Independent debounced writers race — each rebuilds the next URL from its own `searchParams` snapshot at the moment its timer fires, so whichever settles second can silently drop the other's just-committed change. `useTableFiltersUrlState` commits every field together in a single `updateUrl` call per settle window, so there is exactly one writer.
  - `keys` must be a module-level constant array (e.g. `const FILTER_KEYS = ["search", "hasLocale"] as const;`), not an inline literal — it drives the hook's effect dependencies.
  - Non-debounced filters (`Select`s, checkboxes) still call `updateUrl` directly; they don't need to be listed in `keys`.

## Detail → list back navigation

When a detail page has a "Back to `<list>`" control that should restore the list's last paging/filters, use `BackToTableButton` (`components/table/back-to-table-button.tsx`) backed by `lib/list-page/table-return-to`. Do **not** carry list state back via a URL param (e.g. `?from=...`) for this — session-scoped storage keeps detail URLs shareable/bookmarkable without embedding list state, and is naturally scoped per browser tab (a middle-click into a new tab correctly falls back to the bare list path instead of inheriting another tab's filters).

- The list page remembers its own current query in a `useEffect` keyed on `searchParams`: `rememberTableReturnTo(tableKey, searchParams.toString(), parse, scopeId?)`.
- The detail page's back control is `<BackToTableButton tableKey="..." fallbackHref="..." parse={...} buildHref={...} />` (or call `getTableReturnHref(...)` directly outside a `Link`).
- `tableKey` scopes the storage key (e.g. `"data-lists"`, `"submissions"`); also pass `scopeId` when the list itself is per-parent-entity (e.g. a formId for `/forms/:formId/submissions`).
- **`parse` is mandatory and is the whitelist.** It must be the same `parse*ListParams` + `serialize*ListSearchParams` round-trip the list page's own URL parsing already uses (paging clamped to positive ints, enums/culture-codes validated, unknown keys dropped). `table-return-to` re-runs `parse` on read too — defense in depth, since a value written by an older app version (or edited via storage/devtools) must be re-validated before ever being reused for navigation — and falls back to `fallbackHref` if `parse` throws or empties the query. Never pass a function that returns raw/unvalidated input, and `buildHref` must build against a hardcoded list path, never treat the stored value itself as a redirect target.
- `parse` / `buildHref` should be stable references (module-level functions, not inline closures) — they're effect dependencies on `BackToTableButton`.
- Reference implementation: `features/data-lists/view-lists/utils.ts` (`parseDataListsReturnQuery`, `dataListsListHrefFromQuery`), wired into `data-lists-page.tsx` (remember) and `data-list-details-page.tsx` (`BackToTableButton`).
- `features/submissions/list-submission-query/submission-list-return-to.ts` + `back-to-submissions-button.tsx` predate this shared abstraction (bespoke sessionStorage, same shape, not yet migrated). Move it onto `table-return-to` / `BackToTableButton` next time that code is touched rather than adding a third bespoke copy.

## Embed SDK (`src/embed`)

Standalone esbuild IIFE (`public/embed/v1/embed.js`) for third-party host pages. Iframe: `app/(public)/embed/[formId]`.

- **Framework-free bundle.** No `next` / `react` / `@/*` — eslint `no-restricted-imports` on `src/embed/**` and on `features/embed-form/embed-query-params.ts` (the shared contract). Share constants with a relative import, not `@/`.
- **Handshake query keys** live in `embed-query-params.ts` (`EMBED_QUERY_PARAMS` / `EMBED_RESERVED_QUERY_PARAMS`). Fold the reserved set into public-form `IGNORED_PARAMS`. A missed key makes every embed load enqueue an empty partial (h934). Do not re-spell the names.
- **Ignored ≠ stripped.** `cleanupUrl` removes prefill keys only; reserved keys stay on the iframe URL for `getEmbedMessagingContext()`. Parse/validate there (`embedId` charset, http(s) `parentOrigin`). Query input is untrusted — not proof the SDK loaded the page.
- **Do not test embed by opening `/embed/{formId}` alone** — that is the iframe document, not a host; it skips `embed.js`. Host page: WebHost `GET /dev/embed-host` (query is the contract: `formId`, `view=bare` for no chrome, `heightMode`, `token`/`prefill`, `hubBaseUrl`). Local Hub HTTP: use `http://localhost:5000/dev/embed-host` (HTTPS `:5001` cannot load HTTP Hub `embed.js`). Playwright: `e2e/utils/open-embed-host.ts` + `E2E_EMBED_HOST_URL` (API origin, handshake uses `view=bare`). Fill-mode e2e stays on the same-origin mock (fixed-height parent; playground fill is viewport-sized). Public-form data-collection features: check **share and embed**.
- **Height is reported, never pinned.** `EmbedHeightReporter` posts `document.body.scrollHeight` on every mutation/resize; the host clamps it. Do not freeze reporting around submit — the complete page is shorter than the form, so a frozen height leaves the thank-you page below the iframe fold (h947).
- **No viewport-percentage units under `.embedShell`** (`vh`/`vw`/`vmin`/`vmax`/`vi`/`vb` and `s`/`l`/`d` variants). Inside the iframe they resolve against the height we reported, so each resize shrinks the next one. Viewport units belong on standalone `.layoutFullHeight`; `survey-component-embed-css.test.ts` pins this.
- **Scroll signal.** `endatix:scroll` is smooth by default; `onCompleting` sends `behavior: "instant"` so the host is at the iframe top before the form collapses. Current `embed.js` eases the following `endatix:resize` once (`prefers-reduced-motion` skips the transition). Older hosts ignore `behavior` and keep smooth.

## Tests

Screen-out (customer age gate, one-per-user, iframe + share + public) is Playwright, not Vitest:

```bash
cd hub && pnpm test:e2e --grep "Screen-out"
```

Needs Hub `http://localhost:3000`, API `https://localhost:5001` (`dotnet run` in `oss/src/Endatix.WebHost`), embed host `http://localhost:5000/dev/embed-host`. Login is `E2E_EMAIL` plus `E2E_PASSWORD` (macOS may omit the password and use keychain item `endatix-hub-e2e`, account `e2e`). `pnpm dev` and `pnpm test:e2e` trust the .NET dev certificate through `scripts/dev-cert.mjs` (CLI: `scripts/with-dev-cert.mjs`), which exports it on first use when a .NET SDK is installed (`pnpm setup:dev` exports it again). Do not set `NODE_TLS_REJECT_UNAUTHORIZED`. Details: `e2e/README.md` → Screen-out.

Evidence of a green run is the Playwright result and `pnpm exec playwright show-report`. Each test annotates its `formId`. Passing tests delete the form. Failures, and `E2E_KEEP_DATA=1`, leave the form and append it to gitignored `e2e/.screen-out-kept.json`. Do not keep rows on success.

### Unit tests (Vitest)

`pnpm test` watches without coverage (`pnpm test run` runs once); `pnpm test:coverage` runs once with v8 coverage, as the CI shards do. Put a test in a `__tests__/` folder next to the code it tests; `app/` routes and repo-wide checks go in the root `__tests__/`. A few older tests still sit beside their code.

Vitest environment comes from the file name (`vitest.config.mts` projects):

- Only these two names run; a `.spec.ts` or `.test.mts` file is silently skipped.
- `*.test.ts` → `unit` project, `node` environment, `threads` pool, no DOM. Test server code, pure logic and server actions here.
- `*.test.tsx` → `dom` project, jsdom, `vmForks` pool. Test components here.
- A `.ts` test that needs the DOM (`renderHook`, `window`, `document`, `localStorage`) starts with `// @vitest-environment jsdom`. It stays in `unit` and gets its own jsdom. To test a "no `window`" branch, put that case in a `.ts` file without the line instead of stubbing `window` away.
- In `dom` (`.tsx`), `window` is the global object, so `vi.stubGlobal("location" | "window", …)` throws. Mock the module that touches it instead (for example `@/lib/utils/reload-page`).

### Mocks and isolation

Every test starts clean: Vitest 5 clears mock calls by default (`clearMocks`), and the config adds `restoreMocks`, `unstubEnvs` and `unstubGlobals`.

- Don't add `vi.clearAllMocks()`, `vi.restoreAllMocks()`, `vi.unstubAllEnvs()` or `vi.unstubAllGlobals()` to a hook. Call one inside a test only to reset between two steps of that test.
- Clearing keeps implementations. A `mockReturnValue` set in one test is still there in the next, so set the defaults every test needs in `beforeEach`, and use `mockReturnValueOnce` / `mockImplementationOnce` for one test's variation. A `…Once` value stays queued until something calls the mock, even into the next test, so queue it only for a call the test makes. Never replace a method on a shared mock object (`mockThing.run = vi.fn(...)`): it stays for every later test.
- `vi.mock` only at module scope; Vitest hoists it. Change its behaviour per test with `vi.mocked(fn).mockReturnValue(...)`.
- Set `NODE_ENV` with `vi.stubEnv("NODE_ENV", …)`. `env.d.ts` declares it read-only, as Next does, so `process.env.NODE_ENV = …` fails `pnpm typecheck`.
- Create `vi.spyOn`, `vi.stubGlobal` and `vi.stubEnv` in `beforeEach` or the test, never at module or `describe` scope. The config undoes them before every test, so one made outside a hook is already undone when some or all of the tests run, and a `not.toHaveBeenCalled()` on a restored spy passes without checking anything. Use `vi.stubGlobal`, not `global.x = …` or `Object.defineProperty(globalThis, …)`, which nothing undoes. For jsdom's missing `ResizeObserver`, call `stubResizeObserver()` from `@/test/stubs/resize-observer` in `beforeEach`.
- State outside mocks is not reset for you: SurveyJS `Serializer` properties, registries, module caches. Reset it in `beforeEach`, with the module's `…ForTests()` helper when it has one.
- Mock at the boundary: the API client (`@/lib/endatix-api`, or `fetch`), `@/auth`, `next/navigation`, `next/headers`, `next/cache`, toasts. A component test may mock its slice's server action (`../x.action`), the client-to-server edge. Prefer running the slice's own modules to mocking them. `server-only` is aliased to `test/mocks/server-only.ts` in the config, so never `vi.mock` it.
- Run `pnpm test run --sequence.shuffle` to check that no test depends on the order.

### What makes a good assertion

- Assert on what the code returns or renders: the `Result`, the text on screen, the redirect, the stored value. A mock-call assertion alone proves only the wiring; use it when the call is the behaviour (the request sent to the API, the toast shown), and check the arguments, not just that it was called.

### Arrange / Act / Assert

AAA regions in every `it` that has distinct phases:

```ts
it("renders the xlsx glyph", () => {
  // Arrange & Act
  const { container } = render(<FileKindIcon kind="xlsx" />);

  // Assert
  expect(container.querySelector("svg")?.className).toContain("file-spreadsheet");
});
```

- Setup then call then expect → `// Arrange` / `// Act` / `// Assert`.
- Render+assert or a table of `expect(fn())` with no setup → `// Act & Assert`.
- Skip labels only when the whole `it` is a one-liner (`expect(fn()).toBe(x)`). Folders: [`project-structure.md`](project-structure.md) Testing Convention.

## SonarCloud quality gate

SonarCloud Free can't edit the "Sonar way" gate, so `build-ci.yml` applies it with [`scripts/sonar-gate.mjs`](scripts/sonar-gate.mjs) after the scan (same policy as endatix/endatix#1319). On PRs, red bugs, vulnerabilities, hotspots or coverage on new code fail the job, and duplication (`SONAR_ADVISORY_METRICS`) only warns. On pushes to `main` the gate only reports (`*`): the code is already merged, and the PR was the place to stop it. New code on `main` starts at the last stable release (`sonar.projectVersion` from the latest `vX.Y.Z` tag). When a block reaches its third copy, open a `tech-debt` issue for it. Add `sonar.cpd.exclusions` only for boilerplate the SonarCloud duplication data shows.

`pnpm lint` runs the untyped `eslint-plugin-sonarjs` rules SonarCloud's profile flags here, listed in `eslint.config.mjs` with their Sonar keys, so a hit fails lint before it fails the gate. Add a rule there once its current hits are fixed. A skipped test (`test.skip`, `it.skip`) needs a comment on the line above it saying why: both ESLint and SonarCloud (S1607) accept that.

## Mirrored OSS rules

Some Hub modules re-implement an OSS Core rule so the UI can validate before a round trip. Both copies must agree: a Hub-only rule rejects input the API accepts and strands rows already holding that value.

- `lib/url/url-slug.ts` mirrors `Endatix.Core.Common.UrlSlugNormalizer` (normalization + `ReservedSlugs`). Add a reserved name to OSS first, then here; `lib/url/__tests__/url-slug.test.ts` pins the list so drift fails a test rather than a user's save.
- Same rule for any future mirror: state the OSS type in a file header comment and pin the shared data in a test.

## Error Handling

- Preserve API-provided user-facing messages, validation errors, and error codes through the shared result mappers.
- Use `parseZodError()` or `ServerActionState.fromZodError()` for Zod validation failures in form actions. Use `ServerActionState.fromFailure()` for operational `Result` errors on those same FormData actions.
- For any `ApiResult<T>`, prefer `toResult(...)` — it maps to `Result` and owns unexpected-failure telemetry when `logMessage` / `loggerName` are set. Expected validation/auth/403/404/rate-limit are suppressed inside `toResult`; do not duplicate that classification with local filters or ad hoc `TelemetryLogger.error` on `!apiResult.success`.
- `toResult` / `mapApiErrorToResult` must preserve ProblemDetails support fields on `Result` errors: `traceId`, `statusCode`, and `errorCode`. Do not drop them when mapping.
- Do not log expected user/action failures such as validation, authentication, or authorization failures as application errors.
- Use `TelemetryLogger` for unexpected operational failures outside an `ApiResult` path (e.g. thrown errors, composing-action workflow failures). Only log safe scalar attributes (`errorCode`, ids already shown in UI, status/method/endpoint from `mapApiErrorToTelemetryAttributes`); never log tokens, cookies, raw request bodies, field values, or raw API detail/message strings.
- **Composing actions** (workflows that call other actions returning `Result<T>`): do **not** call `toResult` again. Check `Result.isError`, return/combine user-facing messages, and if you must log the workflow failure use safe scalars only. API telemetry belongs in the leaf that received `ApiResult` via `toResult`.

### Server loaders vs `error.tsx`

- When a server loader already has an `ApiResult` (list pages, detail fetches), **return `Result<T>`** and render fallback UI (`HubPageLoadError` / `ResultLoadErrorView`). Do **not** dump `ApiResult.error.message` as red text and do **not** `throw` into `error.tsx` — Next only forwards `message` + `digest`, so API `traceId` / `statusCode` are lost and the page may show a misleading 500.
- Sibling `Suspense` regions: each `ResultLoadErrorView` is independent. Two failing Result loaders show **two** branded error blocks in their slots; toolbar/layout stay. A **throw** in a sibling (e.g. folders `await` without Result) still hits `error.tsx` and replaces the **whole** route segment, including successful siblings. Isolate only the loaders you convert to Result; do not mix throw + Result if you need both regions to keep rendering.
- `error.tsx` / `global-error.tsx` are for **uncaught** exceptions only. Next.js forwards `error.message` (generic in production for Server Components) plus `error.digest` (hash to match server logs). Show digest on the support box; send it with PostHog `trackException`. Use stable `retry()` (not `reset()`). `global-error` must ship its own `<html>`/`<body>` + `globals.css`. Do **not** adopt `catchError` / graceful-degrading HTML snapshots for loaders — keep known `ApiResult` failures as `Result`.
- Drive chrome from `statusCode` / `Result.errorType` via `unexpectedErrorUiFromResult`, not by sniffing `error.message`.
- Reference — single Result list: `features/data-lists/view-lists/` and `features/platform-admin/list-tenants/`. Composed GET + post-fetch redirect: `features/submissions/list-submissions/` (page-load outcome). Other `(main)` pages may return `HubPageLoadError` directly when the loader is a single Result with no redirect.

### Error page chrome (`ErrorPage`)

- Every full-page error renders through `components/error-handling/error-page` — 404, 403, auth, unexpected, public share/embed. One centred layout, one sheep, one type scale. Do not hand-roll an error screen with its own icon treatment.
- `code` is the **watermark** and takes an HTTP status only (`404`, `500`, `403`). Anything longer than 4 characters is ignored by design: a phrase wraps across the copy it sits behind. Put the words in `eyebrow`.
- `eyebrow` is the short label (`Form not found`), `title` is the sentence (`We couldn't find that form.`). Never repeat one in the other — the watermark, eyebrow and title used to say "Form not found" three times.
- Rendering custom error data? Type the copy map as `ErrorPresentation` (`lib/errors/error-presentation.ts`) — its fields _are_ `ErrorPageProps`, so `<ErrorPage {...presentation} />` renders it and `<ErrorPage {...presentation} title="…" />` overrides a field; look it up with `resolveErrorPresentation(map, key, fallback)`, and if the surface also shows a support code call it `supportCode`, never `code`.
- The sheep scales through `--sheep-scale` and pauses under `prefers-reduced-motion`; both live in `not-found-sheep.css`. Don't add per-call-site sizing.
- Absent diagnostics render as a dash on the row, not as a sentence about what is missing.

### Example: API leaf action (`toResult`)

```typescript
const result = toResult(await api.dataLists.delete(dataListId), {
  fallbackMessage: "Failed to delete data list",
  logMessage: "Failed to delete data list",
  loggerName: "data-lists",
});

if (Result.isSuccess(result)) {
  revalidatePath("/(main)/data-lists");
}

return result;
```

### Example: FormData action (`fromZodError` / `fromFailure`)

```typescript
const validated = schema.safeParse(rawData);
if (!validated.success) {
  return ServerActionState.fromZodError(validated.error, rawData);
}

const result = toResult(await api.reporting.exportFormats.create(body), {
  fallbackMessage: "Failed to create export format.",
  logMessage: "Failed to create export format.",
  loggerName: "export.manage-export-formats",
});
if (Result.isSuccess(result)) {
  revalidatePath("/settings/organization/export-formats");
  return { isSuccess: true, message: "Export format created." };
}

return ServerActionState.fromFailure(result, rawData);
```

### Example: composing action (rollback / multi-step)

```typescript
const imported = await replaceDataListItemsAction(...);
if (Result.isError(imported)) {
  const rollback = await deleteDataListAction(dataListId);
  if (Result.isError(rollback)) {
    TelemetryLogger.error(
      "Failed to roll back data list creation after import failure",
      undefined,
      { dataListId, errorCode: rollback.errorCode },
      "data-lists.createWithImport",
    );
    return Result.error(
      `${imported.message} Cleanup failed (id: ${dataListId}).`,
      imported.details,
      imported.errorCode,
    );
  }
}
return imported;
```

## UI Feedback

- Client UI should display messages returned by `Result<T>` or `ServerActionState`.
- Reserve error toasts for non-recoverable failures and prefer inline validation for recoverable form errors.

## API-sourced catalogs (no Hub label duplication)

When the Endatix API exposes a catalog for options, labels, or descriptions (capabilities, naming conventions, feature flags metadata, etc.), Hub must treat that catalog as the source of truth.

- **Do** fetch the catalog (server page / action) and derive select options from it.
- **Do** keep TypeScript unions or Zod enums only for **wire contract** values (`"Submissions"`, `"Native"`, `"csv"`) — those are protocol discriminators, not UI copy.
- **Do not** hardcode parallel Hub catalogs such as `EXPORT_PROFILE_OPTIONS` / `HARDCODED_*` that duplicate API `label` / `description` / `example` fields.
- **Do not** invent fallback option lists when the catalog is empty; show an error or empty state and fix the data load instead.
- Prefer displaying `capability.label` / `format.label` / naming-convention `label` over concatenating Hub-authored strings.

**Status (reporting export):**

- Done: Hub derives create-form options + type labels from `GET /settings/export-capabilities` and column naming from `GET /settings/export-naming-conventions` (`lib/endatix-api/reporting/export-format-types.ts` projects only; no Hub label catalog).
- Not yet: target group headings still use raw wire enum names; no i18n for API-sourced copy; no codegen of wire unions/labels from .NET into TypeScript.

**Hints / follow-ups:** route remaining Hub-authored strings through i18n (or keep them only on the API); consider CI that generates TS wire unions (and optional label maps) from Reporting contracts/capabilities so Hub and .NET stay aligned. When a stronger pattern ships, update this section so agents keep following it.

## Analytics

- In client components, use `useTrackEvent()` from `features/analytics/posthog/client` and track success transitions from effects or event handlers. Guard effects with refs when a state transition should emit once.
- In server actions or server-only code, import tracking helpers from `features/analytics/posthog/server`.
- Do not include tokens, emails, raw form values, or other PII in analytics properties. Prefer safe booleans, ids that are already public in the UI, feature names, and action names.

## Agent skills

Paths and commands below are relative to this repo's root, whether it is a standalone clone or a submodule of another repo. A parent repo's `## Agent skills` section describes that repo, not this one.

### Issue tracker

Endatix GitHub issues on the Overlord project, filed and tracked through the `track-work` skill. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context. `GLOSSARY.md` and `docs/adr/` at the root are created lazily by `domain-modeling`. Until then, Hub route and feature names live in endatix-saas at `.agents/skills/docs-contribution/resources/agent-glossary.md` (the superproject, when this repo is its `hub/` submodule). See `docs/agents/domain.md`.

### Commands

- Prerequisites: Node from `.nvmrc` and pnpm within `engines.pnpm` (see [Toolchain](#toolchain-node--pnpm)); `pnpm install` first. `pnpm dev` needs an Endatix API (`ENDATIX_BASE_URL`, see `.env.example`). e2e starts no server: it needs the Hub already running on `pnpm dev` (`BASE_URL`, default http://localhost:3000), the API (`E2E_API_URL`, default `https://localhost:5001/api`) and `E2E_EMAIL` plus `E2E_PASSWORD` (macOS can use the keychain instead of the password; see [Tests](#tests) and `e2e/README.md`)
- Build: `pnpm build`
- Test: `pnpm test run` (Vitest, one run, no coverage); with coverage as in CI: `pnpm test:coverage`; e2e: `pnpm test:e2e`
- Lint: `pnpm lint`
- Check (types): `pnpm typecheck` (`tsc` over app and test files with `tsconfig.vitest.json`; Vitest and `next build` never type-check tests)
- Check (bundle-budget): when the change touches a path in the `Bundle Budget` workflow's `paths` list (`.github/workflows/bundle-budget.yml`), `pnpm discover-questions && pnpm build:analyze && node scripts/bundle-budget.mjs` (the workflow's steps without `--write`; see Bundle budget below)
- Measure: `<clean-code skill folder>/scripts/python.sh <clean-code skill folder>/scripts/measure.py . --changed --base main --compare`, `<clean-code skill folder>/scripts/python.sh <clean-code skill folder>/scripts/boundaries.py . --base main --compare`, `<clean-code skill folder>/scripts/python.sh <clean-code skill folder>/scripts/solid.py . --base main --compare` (no SOLID count may go up) and `<clean-code skill folder>/scripts/python.sh <clean-code skill folder>/scripts/crap.py --hub . --base main` (runs `vitest related` with coverage) (no changed function over CRAP 10), from this repo's root after `pnpm install` (the measure reads TypeScript from `node_modules`; `python.sh` picks the first Python 3.11+ and exits 2 with one line when there is none)
- Check (quality): `git diff --name-only --diff-filter=d --merge-base origin/main -- '*.ts' '*.tsx' | xargs -r pnpm exec eslint --no-warn-ignored --rule '{"sonarjs/cognitive-complexity":["warn",15],"complexity":["warn",10],"max-params":["warn",5]}'` (after `git fetch`). Sonar's size rules on the changed files, for agent runs only: `pnpm lint` and CI leave them off until main is clean. Fix every warning in a function the change touches
- Run: `pnpm dev` (http://localhost:3000)
- Debug (slow request): `pnpm dev` turns on Next.js Request Insights (`lib/hosting/request-insights.ts`, `next dev` only). Open the Next.js Dev Tools badge → Request Insights for a request's timeline, server fetches and cache hits. Agents read the same data while `pnpm dev` runs with `pnpm next experimental-request-insights list --json` or the Next MCP server's `get_request_insights` tool
- Slow route (optional): Vercel's `next-performance` skill (`npx skills add vercel/next.js --skill next-performance`, not installed here) reproduces a request and reads its timeline, and uses the Turbopack Bundle Analyzer for slow browser navigation. Guide: https://nextjs.org/docs/app/guides/request-insights
- Bundle size: `pnpm build:analyze` (`next build --analyze`) also writes the bundle report to `.next/diagnostics/analyze` (a static folder; serve it to browse). It skips the linked-externals check, so it does not replace `pnpm build`. `pnpm next analyze` analyzes without a build and serves the report on port 4000
- Bundle budget: `bundle-budget.json` holds each route's gzipped client JavaScript limit (`initial`, and `total` with dynamic imports) plus `main`, the size `main` measured at the last re-baseline; the limit is that plus `headroom` (2%). The `Bundle Budget` workflow fails a PR when a route is over its limit, or is more than the headroom smaller than `main` and the budget was not re-baselined; its run summary has the per-route table with limit, main and head sizes. Re-baseline: take the Linux runner's numbers, not a local build's (gzip differs by a few bytes per route; a difference of 100 bytes or less counts as the same size). On `main`, `gh run download <Bundle budget run id> --repo endatix/endatix-hub -n bundle-budget` and copy the file to `bundle-budget.json`; or locally on a clean `main`, `pnpm bundle-budget:rebaseline` (`pnpm discover-questions && pnpm build:analyze`, then `node scripts/bundle-budget.mjs --rebaseline`, optional `--headroom 0.03`), which resets every limit up or down and refuses a dirty tree or another branch without `--force`. A PR that made a route smaller runs `pnpm bundle-budget:rebaseline --shrink-only`: it lowers only the routes that shrank (and adds or drops routes) and never raises a limit. A PR that grows a route on purpose raises that route's limit by hand. On `main` the check only reports: a red `main` run means drift passed the headroom, so re-baseline (a budget-only PR) before the next PR pays for it. `node scripts/bundle-budget.mjs` after `pnpm build:analyze` prints the same table (`--write` writes the full re-baselined file to `.next/diagnostics/bundle-budget.json`)
- PR title scope: `h[0-9]+|deps|deps-dev` (the full title and branch rules are in [CONTRIBUTING.md](CONTRIBUTING.md))
- Branch name: `<type>/h<issue>-<slug>`

### Verification

No verify skill in this repo. Run the Hub with `pnpm dev` against an API and check the change in the browser; `next-dev-loop` covers runtime checks, Playwright (`pnpm test:e2e`) the scripted ones. When this repo is the `hub/` submodule of endatix-saas, that workspace's `verify-endatix` and `clean-code` skills also cover the Hub; use them from there.

### Shared folders

- Always in the workspace root's `.agents` (this checkout, or the parent repo's root when the Hub is a submodule), also from a worktree. `agent-folders.sh` resolves it; do not resolve the checkout yourself. Removing a worktree deletes its gitignored files.
- One folder per branch: work files (review reports, handoffs) in `.agents/work/<branch>/`, evidence (screenshots, videos, logs) in `.agents/evidence/<branch>/`, with `/` in the branch turned into `-`. On the default branch the name is `<YYYY-MM-DD>-<slug>`.
- Never build a name yourself: `scripts/agent-folders.sh` in the `setup-endatix-skills` skill's folder prints it (`work`, `evidence`, or `next work review.md` to claim a round).
- A skill ends its report with the absolute path of every file it wrote there.
- Model roles: `.agents/endatix-models.local.yaml`, one section per harness. Gitignored and per checkout: each worktree has its own copy, lost when the worktree is removed.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
