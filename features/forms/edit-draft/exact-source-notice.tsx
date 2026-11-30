"use client";

import { Button } from "@/components/ui/button";
import { downloadText } from "@/lib/utils/files-download";

export function ExactSourceNotice({source}: Readonly<{source: string}>) {
  return <section role="alert" className="space-y-2 p-4">
    <p>This form contains a number the designer cannot represent exactly. It has not been changed.
      Download the original JSON to keep the exact values.</p>
    <Button onClick={() => downloadText(source, "form.json", "application/json")}>Download original JSON</Button>
  </section>;
}
