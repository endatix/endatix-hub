import type { FormCheckFinding, FormPublicationCheck } from "@/lib/endatix-api/forms/types";
import { sameObservation, type DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { Result, type ResultType, type Error as ResultError } from "@/lib/result";
import { latestCheck, readCheck, startCheck } from "./publication.action";
import {pollInterruption} from "./publication-interruption";
import { FindingObservations, type RecordReport } from "./finding-observations";
import { reviewStorageKey } from "./publication-run";

export interface CheckState {
  status: "pending" | "checking" | "checked" | "failed";
  id: string | null;
  findings: FormCheckFinding[];
  error?: string;
}
export const pendingCheck: CheckState = {status:"pending",id:null,findings:[]};

interface Source { formId:string; observed:DraftObservation & {scope:string} }
const started = new EventTarget();
interface Events {
  change(state:CheckState):void;
  stale():void;
  denied(error:ResultError):boolean;
}

/** Owns only the check-only operation. Publishing can proceed while its item is being polled. */
export class CheckRun {
  private state = pendingCheck;
  private generation = 0;
  private starting = false;
  attempt?: string;
  readonly observations:FindingObservations;
  private startedReport:RecordReport;
  constructor(private source:Source, private events:Events) {
    this.observations=new FindingObservations(reviewStorageKey(source.observed.scope,source.observed));
    this.startedReport=this.observations.begin();
  }

  private update(state:Partial<CheckState>) {
    this.state = {...this.state,...state};
    this.events.change(this.state);
  }
  stop() {
    this.generation++;
    this.starting = false;
    this.update({id:null});
  }
  offline() {
    this.stop();
    this.update({...pendingCheck,error:undefined});
  }
  onAnotherStart(listener: () => void, signal: AbortSignal) {
    started.addEventListener(this.observationKey, event => {
      if ((event as CustomEvent).detail !== this) listener();
    }, {signal});
  }
  private get observationKey() {
    const {scope, version, baselineToken} = this.source.observed;
    return JSON.stringify([scope, version, baselineToken]);
  }
  observe = async (read = latestCheck) => {
    if (this.starting) return false;
    const generation = ++this.generation;
    const record=this.observations.begin();
    try {
      const result = await read(this.source.formId, this.source.observed);
      if (generation !== this.generation) return false;
      if (Result.isError(result) && result.statusCode === 404) {
        this.update({...pendingCheck, error:undefined});
        return false;
      }
      this.startedReport=record;
      return this.acceptLatest(result);
    } catch {
      if (generation === this.generation) this.failed("Could not reach the server.");
      return false;
    }
  };
  private acceptLatest(result:ResultType<FormPublicationCheck>) {
    // A publish refusal can carry newer findings than the same check-only attempt.
    if (Result.isSuccess(result) && result.value.id === this.attempt && this.state.status === "checked")
      return this.matches(result.value);
    this.state = {...pendingCheck};
    this.receive(result);
    return this.state.status === "checked";
  }
  useReport(findings:FormCheckFinding[]) {
    this.generation++;
    this.starting = false;
    this.update({status:navigator.onLine ? "checked" : "pending",id:null,findings,error:undefined});
    return this.state;
  }
  async begin(refresh:boolean) {
    if (refresh && (this.starting || this.state.id)) return;
    await this.start(refresh);
  }
  private async start(refresh:boolean) {
    this.startedReport=this.observations.begin();
    const generation = ++this.generation;
    this.starting = true;
    this.update({status:"checking",id:null,error:undefined});
    try {
      if (!refresh && !await this.known(generation)) return;
      if (generation !== this.generation) return;
      const result = await startCheck(this.source.formId,this.source.observed,refresh);
      if (Result.isSuccess(result)) started.dispatchEvent(new CustomEvent(this.observationKey, {detail:this}));
      if (generation === this.generation) this.receive(result);
    } catch {
      if (generation === this.generation) this.failed("Could not reach the server.");
    } finally {
      if (generation === this.generation) this.starting = false;
    }
  }
  private async known(generation:number) {
    const result = await latestCheck(this.source.formId,this.source.observed);
    if (generation !== this.generation) return false;
    if (Result.isError(result)) {
      if (result.statusCode === 404) return true;
      this.failure(result);
      return false;
    }
    if (!this.matches(result.value)) return false;
    this.startedReport(result.value.findings?.findings ?? [],result.value.id);
    this.update({findings:result.value.findings?.findings ?? []});
    return true;
  }
  read = async () => {
    const {id} = this.state;
    const generation = this.generation;
    if (!id) return null;
    try {
      const result = await readCheck(this.source.formId,id,this.source.observed.scope);
      if (generation !== this.generation || id !== this.state.id) return null;
      if (Result.isError(result) && !pollInterruption(result)) {
        this.update({error:result.message});
        return null;
      }
      return result;
    } catch {
      if (generation === this.generation) this.update({error:"Could not read check progress."});
    }
    return null;
  };
  receive = (result:ResultType<FormPublicationCheck> | null) => {
    if (!result) return;
    if (Result.isError(result)) return this.failure(result);
    const check = result.value;
    if (this.state.id && this.state.id !== check.id) return this.failed("The check identifier changed.");
    if (!this.matches(check)) return;
    this.attempt = check.id;
    if (check.status === "queued" || check.status === "checking") return this.update({id:check.id,status:"checking",error:undefined});
    this.finish(check);
  };
  private finish(check:FormPublicationCheck) {
    if (check.status === "failed" || !check.findings || !["checked","refused"].includes(check.status))
      return this.failed(check.failureReason ?? "Could not complete check.");
    if (check.status === "refused" && !check.findings.findings.some(f => f.blocking))
      return this.failed("The server refused the check without a blocking finding.");
    this.startedReport(check.findings.findings,check.id);
    this.useReport(check.findings.findings);
  }
  private matches(check:FormPublicationCheck) {
    if (check.mode !== "check" || check.formId !== this.source.formId ||
        (check.findings && check.findings.draftVersion !== check.draftVersion) ||
        !sameObservation(this.source.observed,{version:check.draftVersion,baselineToken:check.baselineToken})) {
      this.failed("The check does not match this draft.");
      return false;
    }
    return true;
  }
  private failed(message:string) { this.update({status:"failed",id:null,error:message,findings:[]}); }
  private failure(error:ResultError) {
    this.failed(error.message);
    if (error.statusCode === 412) this.events.stale();
    else this.events.denied(error);
  }
}
