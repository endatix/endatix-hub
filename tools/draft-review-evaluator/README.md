# Pair a draft review evaluator

The evaluator is a separate Node process. It has a fixed mutual-TLS endpoint, `POST /api/internal/draft-reviews/evaluate`, and returns an evaluated candidate and findings to the Forms API. It has no Hub session, review signing key, write client or database. Run it under a different OS identity or container from the Hub, with only its own TLS files mounted. Do not proxy browser traffic or terminate mutual TLS before the evaluator.

## Build and pin

1. In the public `endatix/endatix` checkout at `3cc24240406c638b12bb3d925861a0921ea8297e`, run `pnpm install --frozen-lockfile` and `pnpm --filter @endatix/form-tools build`. From `packages/form-tools`, run `pnpm pack --pack-destination <output-directory>`.
2. In the Hub checkout, install the frozen workspace lockfile. Run `node tools/draft-review-evaluator/build.mjs <path-to-endatix-form-tools-0.0.0.tgz> <output-directory>/evaluator.cjs`. Run and deploy on a supported Node 22 or 24 runtime. Keep the license beside the executable. The builder checks the tarball's SHA-256 and the installed `survey-core` version before bundling both. The embedded SurveyJS library includes its upstream MIT notice.
3. Record the printed `evaluatorDigest` and `surveyCoreVersion` on both sides. Configure the API's evaluator digest with the **executable digest**, not the tarball digest or npm package version. Test the built artifact with `DRAFT_EVALUATOR_ARTIFACT=<output-directory>/evaluator.cjs node --test tools/draft-review-evaluator/test/pair.test.mjs`. The test generates its own temporary CA and peer certificates.

| Evaluator setting | Value |
| --- | --- |
| `DRAFT_EVALUATOR_DIGEST` | Expected SHA-256 of `evaluator.cjs`, lowercase hex |
| `DRAFT_EVALUATOR_CERT_FILE`, `DRAFT_EVALUATOR_KEY_FILE` | Server TLS certificate chain and matching private key |
| `DRAFT_EVALUATOR_CLIENT_CA_FILE`, `DRAFT_EVALUATOR_CLIENT_SHA256` | CA for the API client and SHA-256 of its leaf certificate (DER, lowercase hex) |
| `DRAFT_EVALUATOR_HOST`, `DRAFT_EVALUATOR_PORT` | Bind address and port; defaults to `127.0.0.1:8443` |

Start with `node <output-directory>/evaluator.cjs`. Configure the compatible Forms API with the fixed HTTPS origin, its client certificate/key, trust in the evaluator CA, pin of the evaluator leaf, executable digest and `survey-core` version. Wrong pins or missing trust must prevent preparation. Keep the evaluator private to the paired API. It accepts at most 4 MiB of request JSON, 1 MiB per inner document, 64 levels and 512 ordered operations. One bounded worker evaluates at a time; busy or unavailable returns 503.

## Browser confirmation is separate

Only the Hub server gets `DRAFT_REVIEW_SIGNING_KEY_FILE` (a separate P-256 PKCS#8 private key), `DRAFT_REVIEW_SIGNING_KEY_ID`, `DRAFT_REVIEW_AUDIENCE`, the configured public `AUTH_URL`, its Auth.js secret, and its trusted HTTPS API destination. Register the matching consent audience, key ID and public key on the Forms API. Do not reuse an evaluator TLS key, native API token-signing key or authentication cookie secret.

Opening the review displays the stored immutable operations and findings. With compatible trust, permissions and an independent native Hub login, the person may explicitly confirm that displayed change. A missing cookie, wrong origin, session substitution, stale binding, unavailable API, or authoritative policy refusal cannot fall back to an ordinary draft PUT. Current policy, active login lineages, separation from the initiating login, atomic acceptance and receipt recovery are verified by Forms. This is not OAuth consent.

Before signing, the Hub requests `auth/me` without its permission cache, using the same reviewer bearer it sends to Forms. The account, home tenant and all required rights must match in that one response. A saved receipt must advance the reviewed Version; an unchanged receipt must retain it. Those checks apply both to the confirmation reply and when reopening a review after a lost reply.
