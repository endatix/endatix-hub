/** The clicked button goes away, so the focus moves to what takes its place in the menu. */
const focusInMenu = (slot: string) =>
  document
    .querySelector<HTMLElement>(`[data-sidebar=sidebar] [data-slot=${slot}]`)
    ?.focus();

export const focusChecklist = () => focusInMenu("first-steps-toggle");
export const focusGetStarted = () => focusInMenu("get-started");
