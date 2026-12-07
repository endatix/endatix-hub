import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";

const EVIDENCE_DIR = process.env.E2E_EVIDENCE_DIR;

/** Opens Creator's JSON Editor tab, from the tab strip or its More menu. */
export async function openJsonTab(page: Page): Promise<void> {
  await expect(
    page.getByRole("tab", { name: "Designer", exact: true }),
  ).toBeVisible();
  const jsonTab = page.getByRole("tab", { name: "JSON Editor", exact: true });
  if (!(await jsonTab.isVisible())) {
    await page
      .getByRole("tablist")
      .getByRole("button", { name: "More", exact: true })
      .click();
  }
  const jsonItem = page.getByRole("menuitem", {
    name: "JSON Editor",
    exact: true,
  });
  if (await jsonItem.isVisible()) {
    await jsonItem.click();
  } else {
    await jsonTab.click();
  }
}

type MonacoEditorHandle = {
  getValue: () => string;
  getModel: () => {
    findMatches: (
      text: string,
      searchOnlyEditableRange: boolean,
      isRegex: boolean,
      matchCase: boolean,
      wordSeparators: string | null,
      captureMatches: boolean,
    ) => { range: unknown }[];
  } | null;
  focus: () => void;
  setSelection: (range: unknown) => void;
  trigger: (source: string, handlerId: string, payload: unknown) => void;
};
type MonacoWindow = Window & {
  monaco?: { editor: { getEditors: () => MonacoEditorHandle[] } };
};

const NO_MONACO_EDITOR = "<no Monaco editor>";

/**
 * The JSON editor's text, read from Monaco (`window.monaco`, set by the Hub's loader):
 * the DOM holds only the visible lines. The pages these helpers drive mount one editor.
 */
export async function jsonEditorText(page: Page): Promise<string> {
  return page.evaluate((missing) => {
    const editors = (window as MonacoWindow).monaco?.editor.getEditors() ?? [];
    return editors[0]?.getValue() ?? missing;
  }, NO_MONACO_EDITOR);
}

/** Waits until the open JSON editor's text contains `text`. */
export async function expectJsonEditorText(
  page: Page,
  text: string,
): Promise<void> {
  await expect(page.locator(".monaco-editor").first()).toBeVisible();
  await expect.poll(() => jsonEditorText(page)).toContain(text);
}

/** Replaces the whole JSON text with Monaco's own paste command, as a user paste does. */
export async function pasteIntoJsonEditor(
  page: Page,
  text: string,
  expectedText: string,
): Promise<void> {
  await page.locator(".monaco-editor").first().click();
  await page.evaluate((value) => {
    const editor = (window as MonacoWindow).monaco?.editor.getEditors()[0];
    if (!editor) {
      throw new Error("Monaco is not loaded");
    }
    editor.focus();
    editor.trigger("e2e", "editor.action.selectAll", null);
    editor.trigger("keyboard", "paste", { text: value });
  }, text);
  await expectJsonEditorText(page, expectedText);
}

/** Selects the first match of `text`, so the next keypress replaces it. */
export async function selectInJsonEditor(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => {
    const editor = (window as MonacoWindow).monaco?.editor.getEditors()[0];
    const match = editor?.getModel()?.findMatches(value, false, false, true, null, false)[0];
    if (!editor || !match) {
      throw new Error(`"${value}" is not in the JSON editor`);
    }
    editor.focus();
    editor.setSelection(match.range);
  }, text);
}

/** Screenshots a region into E2E_EVIDENCE_DIR, when it is set. */
export async function saveEvidence(
  page: Page,
  region: Locator,
  name: string,
): Promise<void> {
  if (!EVIDENCE_DIR) {
    return;
  }
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await region.screenshot({ path: path.join(EVIDENCE_DIR, name) });
}
