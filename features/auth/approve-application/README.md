# Application sign-in approval

The Hub displays an interaction from its paired OAuth issuer. `/oauth/consent/{interactionId}` is a read-only page until the person selects **Allow** or **Deny**. `/device` accepts the user code from the application; the person checks the device code again before allowing the displayed request. The device credential stays with the polling application.

The first-party client can request an account lookup. If it also requested `offline_access`, the person can separately allow renewal. It is unchecked by default. Neither decision grants access to forms or submissions.

## Pair a self-hosted issuer

Use the same HTTPS API base as the Hub's native sign-in and a canonical `AUTH_URL`. Provision **a dedicated OAuth consent key pair**; keep its private key on the Hub server. Do not use a Forms review, evaluator TLS, session encryption, or issuer token-signing key.

| Hub server setting | Value |
| --- | --- |
| `OAUTH_CONSENT_SIGNING_KEY_FILE` | Path to an ES256 P-256 PKCS#8 private key readable by the Hub process |
| `OAUTH_CONSENT_SIGNING_KEY_ID` | Key identifier registered with this issuer |
| `OAUTH_CONSENT_AUDIENCE` | Consent audience unique to this issuer instance |

The companion issuer must support interaction inspection, device lookup, signed decisions, and browser resumption. The issuer checks the native bearer and signed decision independently; the Hub never issues codes or tokens. Without pairing, requests cannot be approved. Treat interaction references, resume handles, user codes, cookies and assertion headers as sensitive in any operator-configured proxy or request logger.
