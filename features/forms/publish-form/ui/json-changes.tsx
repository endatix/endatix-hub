import { structuredPatch } from "diff";
import { format } from "jsonc-parser";
import type { DraftComparison } from "@/lib/endatix-api/forms/types";

// Format whitespace, preserving number literals that cannot round-trip through a JS number.
function indentJson(json:string) {
  let offset = 0;
  const chunks = format(json,undefined,{insertSpaces:true,tabSize:2,eol:"\n"}).map(edit=>{
    const text = json.slice(offset,edit.offset) + edit.content;
    offset = edit.offset + edit.length;
    return text;
  });
  return chunks.join("") + json.slice(offset);
}

function JsonLine({line}:Readonly<{line:string}>) {
  const marker = line[0];
  const style = marker==="+" ? "bg-success-background text-success" : marker==="-" ? "bg-destructive/10 text-destructive" : "";
  return <span className={`block min-w-full w-fit px-3 ${style}`}><span className="sr-only">{marker==="+" ? "added: " : marker==="-" ? "removed: " : ""}</span>{line}</span>;
}

export function JsonChanges({diff}:Readonly<{diff:DraftComparison}>) {
  const before = indentJson(diff.publishedJson ?? ""), after = indentJson(diff.draftJson ?? "");
  const patch = structuredPatch("live","draft",before,after,undefined,undefined,{context:3,timeout:300});
  return <pre tabIndex={0} aria-label="JSON diff against the live version" className="max-h-[300px] overflow-auto rounded-lg border bg-content-canvas py-2 text-xs leading-relaxed">
    {patch ? patch.hunks.map(hunk=><span className="block" key={`${hunk.oldStart}:${hunk.newStart}`}>
      <span className="block px-3 text-muted-foreground">@@ -{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},{hunk.newLines} @@</span>
      {hunk.lines.map((line,index)=><JsonLine key={index} line={line}/>)}</span>) :
      <><span className="block">Published version</span>{before}<span className="block">Draft</span>{after}</>}
    {patch?.hunks.length===0 && "No JSON changes."}
  </pre>;
}
