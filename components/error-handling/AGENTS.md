# Error page chrome (`ErrorPage`)

- Every full-page error renders through `components/error-handling/error-page` — 404, 403, auth, unexpected, public share/embed. One centred layout, one sheep, one type scale. Do not hand-roll an error screen with its own icon treatment.
- `code` is the **watermark** and takes an HTTP status only (`404`, `500`, `403`). Anything longer than 4 characters is ignored by design: a phrase wraps across the copy it sits behind. Put the words in `eyebrow`.
- `eyebrow` is the short label (`Form not found`), `title` is the sentence (`We couldn't find that form.`). Never repeat one in the other — the watermark, eyebrow and title used to say "Form not found" three times.
- Rendering custom error data? Type the copy map as `ErrorPresentation` (`lib/errors/error-presentation.ts`) — its fields _are_ `ErrorPageProps`, so `<ErrorPage {...presentation} />` renders it and `<ErrorPage {...presentation} title="…" />` overrides a field; look it up with `resolveErrorPresentation(map, key, fallback)`, and if the surface also shows a support code call it `supportCode`, never `code`.
- The sheep scales through `--sheep-scale` and pauses under `prefers-reduced-motion`; both live in `not-found-sheep.css`. Don't add per-call-site sizing.
- Absent diagnostics render as a dash on the row, not as a sentence about what is missing.
