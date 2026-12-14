# Form access

Gates a public form's storage routes (`app/api/public/v0/storage/*`): parse the body, resolve the gate,
run the strategies, then check each object path.

## Public read-urls (`POST /api/public/v0/storage/read-urls`)

Body: `formId` (required), optional `submissionId`, `token`, `tokenType`, and exactly one read target list
(at most 50 strings):

- `urls`: storage objects the respondent reads, such as uploaded answer files.
- `richTextImages`: images in the form's authored rich text (titles, descriptions, choices, HTML
  questions). Each one must also appear in the form definition the gate selects. An image that does not
  appears as `Image is not in the form definition`, and a definition that fails to load as
  `Form definition could not be loaded`. Nothing is signed in either case.
  The gate runs `withDefinition`, so every strategy that grants file view puts that definition on its
  access result (`definitionJson`), and `assert-path/assert-authored-content-image.ts` checks each image
  against it.

Both lists follow the same cookie rule: an anonymous viewer's resume cookie stands in for a missing
`token`; a signed-in viewer's cookie is ignored and form policy decides.

### Resume fallback for `richTextImages`

For an anonymous viewer whose only context is the resume cookie, the cookie is optional. If the API
answers that the partial submission does not exist (not found), the gate falls back to the active
definition under form policy (file view required) and grants reads only. Any other failure (refused,
invalid, unknown) is denied. An explicit `token`, a `submissionId`, or a personalized link is never
optional.
