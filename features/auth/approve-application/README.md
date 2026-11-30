# Application sign-in approval

The Hub displays an interaction from its paired OAuth issuer. `/oauth/consent/{interactionId}` is a read-only page until the person selects **Allow** or **Deny**. `/device` accepts the user code from the application; the person checks the device code again before allowing the displayed request. The device credential stays with the polling application.

Allow with no boxes checked grants only account lookup. For an issuer that supports product-scope issuance, the page shows individual unchecked choices only for the product permissions in the interaction. Each choice explains what the application can do within the person's existing access. Renewal (`offline_access`) is a separate unchecked choice if requested. Deny grants nothing.

`submissions:read` covers both counts and individual rows in the submission list. In the API, `SubmissionsByFormIdSpec` projects the rows and `ListByFormId` returns them through `SubmissionMapper.MapFromDto`. The list itself exposes submitted answers (`JsonData`), `Metadata`, status and timestamps. It can also identify the respondent through `SubmittedBy`, `SubmitterId`, `SubmitterDisplayId` and `SubmitterProfile` where recorded. Keep the browser and device disclosure aligned with that mapper if the issuer changes its projection.

Only a device decision accepts a posted user-code field. Device Allow requires a match; device Deny does not. A browser Allow or Deny carrying that field, even empty, is refused before signing or posting to the issuer.

The Hub signs the selected subset in the issuer's original request order. A scoped resource endpoint alone does not make a permission requestable: the issuer must register it for the client and resource, persist and bind the exact requested and approved lists, and enforce them at issuance and renewal. An identity-only issuer continues to send `[]` or `["offline_access"]` unchanged. An unfamiliar or duplicate requested scope makes the request unavailable.

## Pair a self-hosted issuer

Use the same HTTPS API base as the Hub's native sign-in and a canonical `AUTH_URL`. Provision **a dedicated OAuth consent key pair**; keep its private key on the Hub server. Do not use a Forms review, evaluator TLS, session encryption, or issuer token-signing key.

| Hub server setting | Value |
| --- | --- |
| `OAUTH_CONSENT_SIGNING_KEY_FILE` | Path to an ES256 P-256 PKCS#8 private key readable by the Hub process |
| `OAUTH_CONSENT_SIGNING_KEY_ID` | Key identifier registered with this issuer |
| `OAUTH_CONSENT_AUDIENCE` | Consent audience unique to this issuer instance |

The companion issuer must support interaction inspection, device lookup, signed decisions, and browser resumption. The issuer checks the native bearer and signed decision independently; the Hub never issues codes or tokens. Without pairing, requests cannot be approved. Treat interaction references, resume handles, user codes, cookies and assertion headers as sensitive in any operator-configured proxy or request logger.

A decision requires HTTP 200 with an exact matching receipt. On browser allow **or** deny, the browser navigates directly to the validated issuer resume path so it can present its correlation cookie. The Hub server does not prefetch that path. Consent and device pages use an origin-only referrer policy, including for same-origin submissions.

The opt-in synthetic browser test is `node tools/oauth-consent/test/browser.mjs --run-fixture` from a clean Hub checkout with Playwright Chromium installed. It starts Next dev and a loopback-only HTTPS fixture on a shared browser origin. It checks browser-generated POST headers, document-only resume, device lookup, and a non-final acknowledgement. It does not run the production issuer or redeem OAuth credentials.
