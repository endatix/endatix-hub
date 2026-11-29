import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { findingIdentity } from "./publication-run";

type Stamp = { generation:number; digest:string | null };
type History = { latest:Map<string,Stamp>; reports:Map<string,number> };
export type RecordReport = (findings:readonly FormCheckFinding[], reportId?:string)=>void;

function include(latest:Map<string,Stamp>, key:string, stamp:Stamp) {
  const prior=latest.get(key);
  if (!prior || stamp.generation>prior.generation) latest.set(key,stamp);
  else if (stamp.generation===prior.generation && stamp.digest!==prior.digest) prior.digest=null;
}

/** Observations are immutable. A delayed response can record only the generation it
 * read against, never overwrite a later observation by arriving last. */
export class FindingObservations {
  private readonly prefix:string;
  private readonly displayed=new Map<string,Stamp>();
  constructor(private readonly scope:string) { this.prefix="observed:"+scope; }

  private history():History {
    const latest=new Map<string,Stamp>(), reports=new Map<string,number>();
    for (const entry of Object.keys(localStorage).filter(key=>key.startsWith(this.prefix))) {
      const [key,generation,digest,id]=JSON.parse(entry.slice(this.prefix.length));
      include(latest,key,{generation,digest});
      if (id) {
        const report=JSON.stringify([key,id,digest]);
        reports.set(report,Math.min(reports.get(report) ?? generation,generation));
      }
    }
    return {latest,reports};
  }

  begin():RecordReport {
    try {
      const {latest}=this.history();
      return (findings,id)=>{
        try {this.observe(latest,findings,id);}
        catch {this.displayed.clear();}
      };
    } catch {return ()=>this.displayed.clear();}
  }

  private observe(fence:Map<string,Stamp>,findings:readonly FormCheckFinding[],id?:string) {
    const {reports}=this.history();
    for (const finding of findings.filter(f=>!f.key.startsWith("export/check-incomplete:"))) {
      const digest=findingIdentity(finding), prior=fence.get(finding.key);
      const next=prior?.digest===digest ? prior.generation : (prior?.generation ?? 0)+1;
      const generation=reports.get(JSON.stringify([finding.key,id,digest])) ?? next;
      const entry=this.prefix+JSON.stringify([finding.key,generation,digest,id]);
      localStorage.setItem(entry,"1");
      this.displayed.set(finding.key,{generation,digest});
    }
  }

  private eligible(findings:readonly FormCheckFinding[]) {
    const {latest}=this.history();
    return findings.filter(f=>{
      const current=latest.get(f.key);
      return current?.digest===findingIdentity(f) && current.generation===this.displayed.get(f.key)?.generation;
    });
  }

  private approval(finding:FormCheckFinding) {
    const stamp=this.displayed.get(finding.key);
    return this.scope+JSON.stringify([finding.key,stamp?.generation,findingIdentity(finding)]);
  }
  recordReview(findings:FormCheckFinding[],checked:boolean) {
    try {
      const entries=this.eligible(findings).map(f=>this.approval(f));
      if (checked) entries.forEach(entry=>localStorage.setItem(entry,"1"));
      else entries.forEach(entry=>localStorage.removeItem(entry));
      return true;
    } catch {return false;}
  }
  confirmed(keys:string[],findings:FormCheckFinding[]) {
    try {
      const current=new Map(findings.map(f=>[f.key,f]));
      const eligible=new Set(this.eligible(findings).map(f=>f.key));
      return keys.filter(key=>{
        const f=current.get(key);
        return !key.startsWith("export/check-incomplete:") && (!f || (eligible.has(key) && localStorage.getItem(this.approval(f))==="1"));
      });
    } catch {return [];}
  }
  owns(key:string) {return key.startsWith(this.prefix);}
}
