# Submission PDF

- Submission PDF: `features/pdf-export/`. Public token + Hub API routes both call `renderSubmissionPdf`. Bound by server env `PDF_RENDER_TIMEOUT_SECONDS` (default 40, never `NEXT_PUBLIC_`). Public failures: `/export-error?code=&ref=`.
- PDF matrix: ordinary matrices use `PdfMatrixTable` + `computeMatrixDataColumnWidth` (even A4 split, stacked fallback). For `matrixdynamic` with `transposeData: true`, `PdfTransposedMatrix` fits entries across horizontal panels. SurveyJS `visibleColumns` is page-specific: collect visible fields across pages in authored order, and check each cell's visibility. Read answers through `row.isEmpty` / `getCellByColumn`, never `question.value[row.value]`.
- PDF `<Text>`: `pdfPlainText` in [`lib/utils/pdf-plain-text.ts`](../../lib/utils/pdf-plain-text.ts) (lives in `lib/` so `lib/questions/*pdf-answer*` can import it). Not `sanitizeInline`. Hub UI labels: `htmlSanitizer.toPlainText` only.
