import type { FindingProof, FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { findingIdentity } from "./publication-run";

export function missingReviewToken(finding:FormCheckFinding) {
  return finding.origin==="server" && finding.requiresAck && !finding.reviewToken;
}

export function consentValue(finding:FormCheckFinding) {
  if (finding.blocking || !finding.requiresAck) return null;
  if (finding.origin==="hub") return `local:${findingIdentity(finding)}`;
  return missingReviewToken(finding) ? null : `server:${finding.reviewToken}`;
}

// Pin the actual selection, not just its key. Storage events and later reads
// can revoke this tab's consent but cannot upgrade it to a different token.
export class FindingConsent {
  private readonly selected = new Map<string,string>();
  private readonly displayed = new Map<string,string|null>();
  constructor(private readonly prefix:string, restore:boolean) {
    if (!restore) return;
    try {
      for (const entry of Object.keys(localStorage).filter(key=>key.startsWith(prefix))) {
        const value=localStorage.getItem(entry);
        this.restoreEntry(entry.slice(prefix.length),value);
      }
    } catch {this.selected.clear();}
  }
  keys() {return [...this.selected.keys()];}
  private restoreEntry(key:string,value:string|null) {
    if (value?.startsWith("withdrawn:")) this.displayed.set(key,value.slice("withdrawn:".length));
    else if (value) this.selected.set(key,value);
  }

  observe(findings:readonly FormCheckFinding[]) {
    for (const finding of findings) {
      const key=finding.key, value=consentValue(finding);
      const previous=this.displayed.get(key) ?? this.selected.get(key);
      if (previous && previous!==value) this.revoke(key,previous);
      if (value!==this.selected.get(key)) this.selected.delete(key);
      this.displayed.set(key,value);
    }
  }
  private revoke(key:string,previous:string) {
    if (this.selected.get(key)===previous) this.selected.delete(key);
    try {
      const stored=localStorage.getItem(this.prefix+key);
      if (stored===previous || stored===`withdrawn:${previous}`) localStorage.removeItem(this.prefix+key);
    } catch { /* Only the API can reject an obsolete pair held by another tab. */ }
  }

  record(members:readonly FormCheckFinding[],checked:boolean) {
    try {
      for (const finding of members) this.select(finding,checked);
      return true;
    } catch {return false;}
  }
  private withdraw(entry:string,value:string) {
    if (localStorage.getItem(entry)!==value) return;
    try {localStorage.setItem(entry,`withdrawn:${value}`);}
    catch {localStorage.removeItem(entry);}
  }
  private select(finding:FormCheckFinding,checked:boolean) {
    const value=consentValue(finding);
    if (!value) return;
    const key=finding.key, entry=this.prefix+key;
    if (!checked) {
      this.selected.delete(key);
      this.withdraw(entry,value);
      return;
    }
    const stored=localStorage.getItem(entry);
    if (stored!==null && stored!==value && stored!==`withdrawn:${value}`) return;
    if (stored!==value && this.selected.has(key) && this.selected.get(key)!==stored) return;
    localStorage.setItem(entry,value);
    this.selected.set(key,value);
  }
  confirmed(keys:readonly string[],findings:readonly FormCheckFinding[]) {
    const current=new Map(findings.map(f=>[f.key,consentValue(f)]));
    try {
      return keys.filter(key=>{
        const value=this.selected.get(key);
        return !!value && (!current.has(key) || current.get(key)===value) && localStorage.getItem(this.prefix+key)===value;
      });
    } catch {return [];}
  }
  proofs(keys:readonly string[],findings:readonly FormCheckFinding[],skipped:ReadonlyMap<string,string>):FindingProof[] {
    return findings.flatMap(f=>{
      if (!keys.includes(f.key) || !f.requiresAck || f.blocking) return [];
      const selected=this.selected.get(f.key);
      const token=skipped.get(f.key) ?? (selected?.startsWith("server:") ? selected.slice("server:".length) : null);
      return token && token===f.reviewToken ? [{key:f.key,reviewToken:token}] : [];
    });
  }
}
