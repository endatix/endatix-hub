import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { surveyLocation } from "./survey-location";

export interface FindingGroup {
  id: string;
  title: string;
  affects: string[];
  members: FormCheckFinding[];
  keys: string[];
  blocking: boolean;
}

export function groupFindings(findings: FormCheckFinding[]) {
  const groups = new Map<string, FindingGroup>();
  for (const finding of findings) {
    if (finding.code === "export/not-checked") continue;
    const id = finding.group ? `group:${finding.group.key}` : `finding:${finding.key}`;
    const group = groups.get(id) ?? {
      id, title: finding.group?.title ?? finding.message, affects: [], members: [], keys: [], blocking: false,
    } satisfies FindingGroup;
    addMember(group, finding);
    groups.set(id, group);
  }
  return [...groups.values()];
}

function addMember(group: FindingGroup, finding: FormCheckFinding) {
  group.members.push(finding);
  group.affects = [...new Set([...group.affects, ...(finding.group?.affects ?? [])])];
  group.blocking ||= finding.blocking;
  if (finding.requiresAck && !finding.blocking) group.keys.push(finding.key);
}

export function reviewedGroup(receipt: string[], group: FindingGroup, checked: boolean) {
  if (group.blocking) return receipt;
  return checked ? [...new Set([...receipt, ...group.keys])] : receipt.filter(key => !group.keys.includes(key));
}

export function reviewHeading(group: FindingGroup) {
  if (group.blocking) return "Fix before publishing";
  return group.keys.length ? "Needs review" : "Information";
}

function exportCollision({code,data}:FormCheckFinding) {
  if (code !== "export/name-collision" || !data || typeof data !== "object") return;
  if (!("format" in data) || typeof data.format!=="string") return;
  if (!("name" in data) || typeof data.name!=="string") return;
  return {format:data.format,name:data.name,possible:"possible" in data && data.possible===true};
}

export function possibleExportFormats(group: FindingGroup) {
  const formats = group.members.flatMap(finding => {
    const collision = exportCollision(finding);
    return collision?.possible ? [collision.format] : [];
  });
  return [...new Set(formats)];
}

export function findingDetail(finding:FormCheckFinding) {
  const collision = exportCollision(finding);
  if (!collision) return finding.message;
  return `${collision.format} · ${collision.possible ? "possible duplicate" : "duplicate"} “${collision.name}”`;
}

export function findingLocation({path}:FormCheckFinding) {
  const location = path.element || path.page || "";
  const names = location.split("/").filter(segment=>segment.startsWith("name:") || segment.startsWith("index:"))
    .map(segment=>segment.slice(segment.indexOf(":")+1).replaceAll("~1","/").replaceAll("~0","~"));
  return [...(names.length ? names : [location]),path.choice,path.property].filter(Boolean).join(" › ");
}

export function authoredFindingLocation(finding:FormCheckFinding,document?:string) {
  const path = finding.path.element || finding.path.page;
  if (!document || !path?.startsWith("/")) return findingLocation(finding);
  const {node,labels} = surveyLocation(JSON.parse(document),path);
  return node ? [...labels,finding.path.choice,finding.path.property].filter(Boolean).join(" › ") : findingLocation(finding);
}
