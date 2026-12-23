const NAME = "first_steps_expanded";
const MAX_AGE = 60 * 60 * 24 * 7; // like the menu's own

/** Expanded unless the person collapsed it. The checklist only renders in the browser. */
export const readExpanded = () =>
  !document.cookie.split("; ").includes(`${NAME}=false`);

export function writeExpanded(isExpanded: boolean) {
  document.cookie = `${NAME}=${isExpanded}; path=/; max-age=${MAX_AGE}`;
}
