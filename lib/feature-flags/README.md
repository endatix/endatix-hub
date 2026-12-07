# Feature Flags System

A feature flag system with PostHog and environment-variable providers, following the [Vercel flags pattern](https://flags-sdk.dev/) with **server-side evaluation only**.

## 🏗️ Architecture

One **factory selects the provider**, PostHog _or_ environment variables — not a chain. When PostHog is the provider, `FLAG_*` env vars are not consulted; a missing PostHog flag falls back to the flag's `defaultValue`.

```
lib/feature-flags/
├── factories/
│   ├── posthog-flag-settings.ts     # Env predicates: is PostHog the provider?
│   ├── posthog-flag-factory.ts      # PostHog integration
│   ├── environment-flag-factory.ts  # FLAG_* environment variables
│   └── flag-factory-provider.ts     # Factory selector
├── identify.ts                      # distinctId from session
├── flags.ts                         # Flag definitions
├── types.ts                         # TypeScript interfaces
└── utils.ts                         # Main flag() function
```

`connection()` (dynamic pages), process-frozen factory, PostHog vs `FLAG_*`: Hub [`AGENTS.md`](../../AGENTS.md) (Configuration).

## 🎯 Flag Types

### Boolean Flags (Simple Feature Toggles)

```typescript
export const experimentalFeatures = flag({
  key: "experimental-features",
  defaultValue: false,
});

// Usage
const isEnabled = await experimentalFeatures(); // boolean
```

### String/Number Flags (Configuration Values)

```typescript
export const theme = flag({
  key: "theme",
  defaultValue: "light" as const,
});

// Usage
const currentTheme = await theme(); // "light" | "dark"
```

### Object Flags (Complex Configuration)

```typescript
export const aiFeatures = flag<AIFeatures>({
  key: "ai-features",
  defaultValue: {
    enabled: false,
    assistant: { enabled: false, name: "Assistant" },
  },
  parsePayload: (payload) => payload as AIFeatures, // Optional custom parsing
});

// Usage
const ai = await aiFeatures(); // { enabled: boolean, assistant: {...} }
```

## 📊 PostHog Integration

### Automatic Adapter Selection

- Boolean / string flags → v1 callable `adapter` (value)
- Object flags → `adapter.payload`

> ⚠️ **Note**: Both forms go through one `evaluateFlags` call — v1 dropped the `sendFeatureFlagEvents` option. Impressions still differ: `getFlag` fires `$feature_flag_called` (deduped per distinct id, flag and value), while `getFlagPayload` fires nothing. Use a boolean or string flag when you need the flag to show up in PostHog usage reporting.

### Configuration

```bash
# PostHog flags (optional). Omit FLAG_PROVIDER or set environment to use FLAG_*.
FLAG_PROVIDER=posthog
POSTHOG_PROJECT_TOKEN=your_posthog_key
POSTHOG_HOST=https://us.i.posthog.com
# Server-only. Turns on local evaluation (see below).
POSTHOG_SECRET_KEY=phs_your_project_secret_key
```

`POSTHOG_HOST` must be an absolute origin — server flag evaluation cannot use Hub's browser-only `/ingest` rewrite.

### Local evaluation (`POSTHOG_SECRET_KEY`)

`POSTHOG_SECRET_KEY` is a PostHog project secret API key (`phs_…`; a personal API key, `phx_…`, also works). It is server-only: never put it in the public config projection.

|                                                             | Without the secret key                                     | With the secret key                                                           |
| ----------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| How a flag is decided                                       | A `/flags` request to PostHog for each flag on each render | In memory, from flag definitions posthog-node fetches at start and every 30 s |
| PostHog down                                                | The flag's `defaultValue`                                  | The last definitions it fetched, so the last known values                     |
| Flags PostHog cannot decide locally (experience continuity) | `/flags`                                                   | `/flags`                                                                      |

Set it where the Hub runs as a long-lived server, such as the container image. Leave it unset on hosts that start a new process for many requests (Azure Static Web Apps): each start would fetch the definitions again.

### When PostHog is slow or down

Every PostHog decision has a 500 ms deadline in `PostHogFlagFactory`. A decision that misses it, fails, or whose `/flags` request fails gives the flag's `defaultValue`, and the request carries on:

- `/flags` requests time out after 400 ms and are not retried.
- After a failure, every flag takes its `defaultValue` for 30 s without asking PostHog, so a page that reads several flags does not wait out each one.
- One warning per outage goes to `TelemetryLogger` (logger `endatix-hub.feature-flags`). The next is logged after a decision succeeds again.
- On a cold start with the secret key, flags take their defaults until the first definitions arrive.

## 🚀 Usage (Server-Side Only)

### Server Components

```typescript
import { aiFeatures, experimentalFeatures } from '@/lib/feature-flags';

export default async function MyComponent() {
  const ai = await aiFeatures();
  const experimental = await experimentalFeatures();

  return (
    <div>
      {ai.enabled && <AIFeatures assistant={ai.assistant} />}
      {experimental && <ExperimentalUI />}
    </div>
  );
}
```

### Server + Client Pattern

```typescript
// Server Component (evaluate flags)
export default async function ServerContainer() {
  const ai = await aiFeatures();
  return <ClientComponent aiFeatures={ai} />;
}

// Client Component (receive as props)
'use client';
export default function ClientComponent({ aiFeatures }: { aiFeatures: AIFeatures }) {
  return aiFeatures.enabled ? <AIChat /> : null;
}
```

## ⚙️ Environment Variables

```bash
# Boolean flags
FLAG_EXPERIMENTAL_FEATURES=true
FLAG_WHITE_LABELING=true   # apply the brand pack in ENDATIX_BRAND_DIR (lib/branding)

# String flags
FLAG_THEME=dark

# Object flags (JSON)
FLAG_AI_FEATURES='{"enabled":true,"assistant":{"enabled":true,"name":"FormBot"}}'
```

## 🔧 Adding New Flags

1. **Define in `flags.ts`**:

```typescript
export const myFeature = flag({
  key: "my-feature",
  defaultValue: false,
});
```

2. **Use in components**:

```typescript
const isEnabled = await myFeature();
```

## 🎯 Best Practices

- ✅ **Server-side only**: Avoids layout shift and improves performance
- ✅ **Boolean for toggles**: Use for simple on/off features
- ✅ **Objects for config**: Group related settings together
- ✅ **Meaningful defaults**: Always provide sensible fallbacks
- ❌ **No client hooks**: Use server evaluation + props pattern instead

## 🔧 Development

- **Local Development**: `FLAG_*` env vars and code defaults
- **Staging / Production**: PostHog once `FLAG_PROVIDER=posthog` and `POSTHOG_PROJECT_TOKEN` are set

## 📚 Further Reading

- [Server-side vs Client-side Principles](https://flags-sdk.dev/principles/server-side-vs-client-side)
- [Vercel Flags Examples](https://github.com/vercel/flags/tree/main/examples)
