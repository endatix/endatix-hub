import type { FormStorageGateInput } from "../../types";

export interface FormStorageGateRunContext {
  gate: FormStorageGateInput;
  hubAccessToken?: string;
  /**
   * A rich-text read: every strategy that grants file view sets `definitionJson`. The definition is
   * read with `hubAccessToken` (the route's `auth()` credential), or anonymously without one.
   */
  withDefinition?: boolean;
}
