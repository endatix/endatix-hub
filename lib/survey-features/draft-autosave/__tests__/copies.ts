import { webcrypto } from "node:crypto";
import { clear, createStore, keys } from "idb-keyval";
import { vi } from "vitest";
import "fake-indexeddb/auto";
import { stubWebLocks } from "@/test/stubs/web-locks";
import { openTabCopy, type TabCopy } from "../draft-copies";

export const DAY_MS = 24 * 60 * 60_000;
export const device = createStore("form-draft-copies", "copies");
export const scopeOf = (user: string, form = "42", tenant = "1") =>
  JSON.stringify([tenant, user, form]);
export const mine = scopeOf("ann");
export const base = { version: "7", contentHash: "seven" };
export const copyOf = (title: string) => ({
  survey: JSON.stringify({ title }),
  base,
});
/** What is stored, beside the time of a sign-out. */
export const copies = async () =>
  (await keys<[kind: string]>(device)).filter(([kind]) => kind !== "signedOut");
export const titleOf = (tab: TabCopy) =>
  tab.found && JSON.parse(tab.found.survey).title;

export let page: ReturnType<typeof stubWebLocks>;
/** A new browser with nothing kept, and a tab of its own. */
export async function freshDevice() {
  page = stubWebLocks();
  vi.stubGlobal("crypto", webcrypto);
  localStorage.clear();
  await clear(device);
}

/** A designer that kept an edit and then crashed. */
export async function crashWith(title: string, scope = mine, name = "Survey") {
  const tab = await openTabCopy(scope, name);
  // Its tidying up ends while the tab still lives.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await tab.keep(copyOf(title));
  page.closePage();
}
