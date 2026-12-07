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
# Optional, server-only. Turns on local evaluation (see below).
POSTHOG_SECRET_KEY=
```

`POSTHOG_HOST` must be an absolute origin — server flag evaluation cannot use Hub's browser-only `/ingest` rewrite.

### Local evaluation (`POSTHOG_SECRET_KEY`)

`POSTHOG_SECRET_KEY` is a PostHog project secret API key (`phs_…`). It is server-only: never put it in the public config projection.

|                                                                                                 | Without the secret key                                     | With the secret key                                                                                   |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| How a flag is decided                                                                           | A `/flags` request to PostHog for each flag on each render | In memory, from flag definitions posthog-node fetches at start and then polls (every 30 s by default) |
| PostHog down                                                                                    | The flag's `defaultValue`                                  | The last definitions it fetched, so the last known values                                             |
| Flags PostHog cannot decide in memory (a condition on person properties, experience continuity) | `/flags`                                                   | `/flags`                                                                                              |

Set it where the Hub runs as a long-lived server, such as the container image. Leave it unset on hosts that start a new process for many requests (Azure Static Web Apps): each start would fetch the definitions again.

### When PostHog is slow or down

`PostHogFlagFactory` never lets PostHog hold up a render:

- Each flag decision has a 500 ms deadline. A decision that misses it, or fails, gives the flag's `defaultValue`; posthog-node's request is left to finish or time out on its own.
- `/flags` requests time out after 400 ms and are not retried. A `/flags` request that fails (an HTTP error status, a timeout, a network error) counts as a failure too: posthog-node itself would answer without the flag.
- A failure starts a 30 s cooldown. Flags take their `defaultValue` straight away during it, unless posthog-node holds flag definitions (the secret key is set and a definitions poll has succeeded). Then a flag waits at most 50 ms, enough for an answer from the definitions in memory, so the last known values are still served.
- One warning per outage goes to `TelemetryLogger` (logger `endatix-hub.feature-flags`). The outage ends at the next successful flag request (`/flags` or a definitions poll).
- On a cold start with the secret key, flags take their defaults until the first definitions arrive. A definitions request has its own 10 s deadline (posthog-node does not time it out), after which posthog-node asks again.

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
