# Form access

Gates a public form's storage routes (`app/api/public/v0/storage/*`): parse the body, resolve the gate,
run the strategies, then check each object path.

## Public read-urls (`POST /api/public/v0/storage/read-urls`)

Body: `formId` (required), optional `submissionId`, `token`, `tokenType`, and exactly one read target list
(at most 50 strings):

- `urls`: storage objects the respondent reads, such as uploaded answer files and the form's logo or
  images. A content object (`f/…`, `t/…`) must appear in the form definition the gate selects, as a
  plain link (logo, background image, image and image-picker `imageLink`, signature background,
  row and choice `imageUrl`), as a file link in authored markup (`img`, `a href`, `video`, `audio`,
  `source`), as a CSS `url()`, or in the theme that definition carries (`themeModel`, such as the
  theme's background image). Links are compared by the object they name (`contentObjectKey`), so a
  query string, a fragment or percent-encoding does not matter, and the signed link is the object's
  canonical link (its encoded key, without the request's own query string). It gets the same two errors as
  `richTextImages` below. Answer files keep their `s/{formId}/{submissionId}/` path rule. A batch with
  no content object, or on public or disabled storage, does not load the definition.
- `richTextImages`: images in the form's authored rich text (titles, descriptions, choices, HTML
  questions). Each one must also appear in the form definition the gate selects. An image that does not
  appears as `Image is not in the form definition`, and a definition that fails to load as
  `Form definition could not be loaded`. Nothing is signed in either case.
  The gate runs `withDefinition`, so every strategy that grants file view puts that definition on its
  access result (`definitionJson`), and `assert-path/assert-authored-content-image.ts` checks each image
  against it.

Both lists follow the same cookie rule: an anonymous viewer's resume cookie stands in for a missing
`token`; for a signed-in viewer form policy decides, and the cookie only adds the images of the version
their own response was started on. A response that ended, expired or is refused adds nothing.

For a submission token, the gate selects two definitions: the active one with its theme, and the one the
submission was started with (`startedDefinitionJson`), because the resumed page shows those questions
after a newer version is published. When the API leaves that definition out, only the active one counts.
A share link's or personalized link's access token selects its submission's definition alone, which is the
one its page shows.

### Resume fallback for `richTextImages`

For an anonymous viewer whose only context is the resume cookie, the cookie is optional. If the API
answers that the partial submission does not exist (not found), the gate falls back to the active
definition under form policy (file view required) and grants reads only. Any other failure (refused,
invalid, unknown) is denied. An explicit `token`, a `submissionId`, or a personalized link is never
optional.

## Hub content (`POST /api/hub/v0/storage/read-urls`, `POST /api/hub/v0/storage/content/upload-urls`)

`authorize/hub-content-access.ts` reads forms and templates with the caller's credential, so the API's
tenant filter decides, and it reads each item once per request. Not found, forbidden and an invalid id
all mean "not the caller's"; any other API failure (an outage, a lapsed session) is no answer, logged
and refused with its own message.

- **Read:** with private storage, a content object (`f/{formId}/…`, `t/{templateId}/…`) is signed when its
  form or template belongs to the caller's tenant, or when the request's own form or template (the
  `formId` and `templateId` scope, each also the caller's) references it, compared as on the public
  route. A template counts its definition. A form counts its active definition and that definition's
  `themeModel`, its theme (`themeId`), its draft, and, when the scope has a `submissionId`, the
  definition that submission was taken on with its `themeModel`. All are read with the caller's
  credential, so a closed form counts. That covers a copy whose source template or form is gone. Otherwise the object gets
  `Content object is not available`, or `Content access could not be checked` when the API gave no
  answer. Only objects that pass the path rules are checked.
- **Upload:** the caller needs `forms.edit` (form) or `templates.edit` (template), and links are issued
  only for a form or template of the caller's tenant. Any other `itemId`
  gets `404 Item not found`, the same answer as a missing item; no answer from the API is
  `502 Item could not be checked`.

## Form access token (`POST /api/public/v0/forms/{formId}/access-tokens`)

The browser searches a form's lists with this short-lived token. A share link sends its own token in the
body. Any other page sends nothing: the route reads the respondent's response token from the httpOnly
cookie and passes it to the API, so the token also reaches the lists of the version that response was
started on. When the API refuses the response, the route asks again without it, for the live version's
lists. The response's token never goes to the browser; only a tester's own test submission keeps it, for its
saves. The page asks for a new form access token when its
response is first saved, or replaced.
