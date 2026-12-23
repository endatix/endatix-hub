"use client";

import { Button } from "@/components/ui/button";
import { FilePlus2 } from "lucide-react";
import { requestCreateFormSheet } from "../open-sheet";

export { registerOpenCreateFormSheet } from "../open-sheet";

export function OpenCreateFormButton() {
  return (
    <Button type="button" onClick={requestCreateFormSheet}>
      <FilePlus2 data-icon="inline-start" />
      Create a Form
    </Button>
  );
}
