// Preloaded into the fixture's Next process only. Catch a same-host internal
// fetch even if Next sends it directly to its own listener, past the gateway.
import { subscribe } from "node:diagnostics_channel";
subscribe("undici:request:create", ({ request }) => {
  if (request.path.startsWith("/fixture-api/oauth/resume/")) process.stderr.write("UNEXPECTED_SERVER_RESUME\n");
});
subscribe("http.server.request.start", ({ request }) => {
  if (request.url === "/robots.txt") process.stdout.write(`FIXTURE_DEV_LISTENER ${request.socket.localPort}\n`);
  if (request.url.startsWith("/fixture-api/oauth/resume/")) process.stderr.write("UNEXPECTED_SERVER_RESUME\n");
});
