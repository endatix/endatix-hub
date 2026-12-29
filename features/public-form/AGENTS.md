# Public form

The share page and the embed iframe both render this folder. Read [`src/embed/AGENTS.md`](../../src/embed/AGENTS.md) before changing any of these:

- `ui/embed-height-reporter.tsx`: never freeze height reporting around submit (h947).
- `IGNORED_PARAMS` in `application/link-variables.ts`: fold in the reserved embed keys, or every embed load enqueues an empty partial (h934).
- `cleanupUrl` in `application/use-search-params-variables.hook.ts`: it strips prefill keys only. Query input is untrusted.
- `.embedShell` in `ui/survey-component.module.css`: no viewport-percentage units.

Check data-collection changes in both share and embed.
