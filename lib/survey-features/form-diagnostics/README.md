# Form diagnostics

The Diagnostics tab in the form and template designers. It reads the definition on the
canvas and lists what is worth reviewing. It does not certify performance or
security.

## Checks

`form-diagnostics-logic.ts` counts the definition; `ui/diagnostic-checks.tsx`
turns the counts into rows:

- Definition size (flagged above 1 MB) and embedded images.
- Questions (above 100), logic conditions (above 50), choice lists that would
  be smaller as a data list, and file uploads that store answers inline.
- Personalization: audience findings, when the form has an audience.
- Form access and reCAPTCHA, shown as settings, not failures.

## Image conversion

Embedded `data:` images make the definition large. Converting them:

1. **Review.** `ConversionSession.review()` takes the stored source (with the
   canvas edits replayed on it) and lists every image placement and the
   distinct images behind them.
2. **Upload once.** `convertImages` uploads each distinct image a single time
   through the rich-text `ImageUploadContext` store with `{ originalSize: true }`
   (no resizing). Uploads are kept for the editor session, so a retry or a
   second conversion reuses them.
3. **Replace.** `apply()` swaps every placement to its stored URL in one undo
   transaction. One Undo restores the embedded images.
4. **Save.** The author saves as usual. The Save goes through the survey-design
   `DefinitionSource`, which submits the converted source instead of the
   canvas projection.
5. **Measure.** The card shows the measured size change of the converted
   definition.

A stale edit: if the canvas changes, the JSON tab opens, or the form reloads
between review and replace, nothing is applied. The card says "The definition
changed. Review again. No changes applied." Uploaded images stay cached for the
next review. Undo works only while the conversion is the latest edit.

## Who owns what

- `survey-design/definition-source.ts`: `DefinitionSource`, the stored source
  behind one Creator load. Both editors use it on every Save and load: Save
  echoes, JSON tab edits, the conversion generation. Bound by
  `useCreatorJson` (templates) and `useLoadedSurvey` (forms).
- `survey-design/source-definition.ts`: definition equality and replaying
  canvas edits onto a source.
- `form-diagnostics/conversion-session.ts`: `ConversionSession`, image
  conversion only (uploads, review, apply, undo, measured change). It wraps the
  Creator's current `DefinitionSource`; a new load gets a new session.
- `form-diagnostics/image-review-view.ts` and `ui/`: the review card's state and
  rendering.

Production code in `survey-design` and `json-editor` does not import from
`form-diagnostics`. Two of their tests do, to set up a conversion.
