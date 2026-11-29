import type { VersionedDraftComparison, FormCheckFinding, FormDraft, FormPublication, StartPublicationRequest } from "@/lib/endatix-api/forms/types";
import { Result, toActionFailure, type ResultType } from "@/lib/result";
import type { DraftAutosave } from "@/lib/survey-features/draft-autosave/controller";
import { needsReview, persistentReviews, isPublicationTerminal, mergeFindings, refreshAfterPublication, reviewStorageKey } from "./publication-run";
import { readChecks, readComparison, readHead, readPublication, startPublication } from "./publication.action";
import { accessInterruption, lostAdmissionResponse, pollInterruption, type PublicationInterruption } from "./publication-interruption";
import { sameObservation, type DraftObservation } from "@/lib/endatix-api/forms/draft-observation";
import { rememberFirstAdmission, type FirstPublication } from "./first-publication";
import { commitIdentity, isFormPublication, matchesAdmission, matchesReviewedDraft, publicationAnnouncement, retainsCommitReceipt, uncertainPublicationMessage } from "./publication-receipt";

import { CheckRun, pendingCheck, type CheckState } from "./check-run";
import { FindingConsent, consentValue, missingReviewToken } from "./finding-consent";
import { groupFindings, reviewedGroup, type FindingGroup } from "./finding-groups";

export interface PublicationSession {
  parkedNote?: string;
  firstReview?: { version: string; operationId:string|null; findings: FormCheckFinding[]; settled(result: FirstPublication): void };
  formId: string;
  scope:string;
  controller: DraftAutosave;
  head: FormDraft;
  local: FormCheckFinding[];
  close(): void;
  published(label:string):void;
  interrupt(reason: PublicationInterruption): void;
}

type Step = "sheet" | "publish" | "competing";
interface FlowState {
  step: Step; busy: boolean; starting: boolean; error: string;
  check:CheckState; remembered: string[] | null; findings: FormCheckFinding[];
  diff?: VersionedDraftComparison; note: string; refused: boolean;
  watch: string | null; conflict?: string; publication?: FormPublication;
  observedVersion?: string;
  newKeys:string[];
}
const unavailable = "Could not reach the server. Try again.";

export class PublicationFlow {
  private state: FlowState;
  private readonly listeners = new Set<() => void>();
  private lifetime = new AbortController();
  readonly checks: CheckRun;
  readonly reviewKey:string;
  private sync:FormCheckFinding[] = [];
  private competingDraft?:DraftObservation;
  private readonly consent:FindingConsent;
  private readonly skipped = new Map<string,string>();
  private refusal?: {attempt?: string; findings: FormCheckFinding[]};
  constructor(private readonly session: PublicationSession) {
    const {formId,head,scope} = session;
    this.reviewKey = reviewStorageKey(scope,head);
    this.consent=new FindingConsent(this.reviewKey,!session.firstReview && session.parkedNote===undefined);
    const observed = {version:head.version,baselineToken:head.baselineToken,scope};
    this.checks = new CheckRun({formId,observed},{change:check => this.checkChanged(check),
      stale:()=>void this.checkHead(this.lifetime.signal), denied:error=>this.checkDenied(error)});
    this.state = {
      step:"sheet", busy:true, starting:false, error:"", check:pendingCheck,
      remembered:this.consent.keys(), findings:[], newKeys:[], note:session.parkedNote ?? "", refused:false, watch:null,
    };
  }
  snapshot = () => this.state;
  get currentDraftVersion() {
    const local = this.session.controller.savedHead.version;
    const server = this.state.observedVersion;
    return server && BigInt(server) > BigInt(local) ? server : local;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(fields: Partial<FlowState>) {
    this.state = { ...this.state, ...fields };
    if (fields.findings) {
      this.consent.observe(fields.findings);
      this.state.remembered = this.confirmed();
    }
    this.listeners.forEach(listener => listener());
  }
  private confirmed(keys=this.state.remembered ?? []) {
    const currentSkips = this.state.findings.filter(f=>this.skipped.has(f.key) && this.skipped.get(f.key)===f.reviewToken && !f.blocking);
    const regular = this.consent.confirmed(keys,this.state.findings);
    return [...regular,...currentSkips.map(f=>f.key).filter(key=>keys.includes(key))];
  }
  open() {
    const lifetime = new AbortController();
    this.lifetime = lifetime;
    const online = () => {
      if (this.state.step !== "sheet") return;
      this.update({remembered:persistentReviews(this.state.remembered ?? [])});
      void this.checks.begin(!!this.session.firstReview);
    };
    const offline = () => this.checks.offline();
    window.addEventListener("online",online,{signal:lifetime.signal});
    window.addEventListener("offline",offline,{signal:lifetime.signal});
    window.addEventListener("storage",this.reviewStorageChanged,{signal:lifetime.signal});
    const observe = () => { if (this.state.step === "sheet" && navigator.onLine) void this.observeAttempt(); };
    this.checks.onAnotherStart(observe, lifetime.signal);
    window.addEventListener("focus", observe, {signal:lifetime.signal});
    void this.prepare(lifetime.signal);
    if (navigator.onLine) online(); else offline();
    return () => { lifetime.abort(); this.checks.stop(); };
  }
  private readonly reviewStorageChanged = (event:StorageEvent) => {
    if (event.key!==null && !event.key.startsWith(this.reviewKey)) return;
    this.update({remembered:event.key===null ? [] : this.confirmed()});
  };
  private async observeAttempt() {
    const prior = this.checks.attempt;
    const checked = await this.checks.observe();
    if (prior === this.checks.attempt) return checked;
    this.update({remembered:persistentReviews(this.state.remembered ?? [])});
    return false;
  }
  private checkChanged(check:CheckState) {
    if (this.lifetime.signal.aborted || this.state.step !== "sheet") return;
    if (this.refusal && this.refusal.attempt === this.checks.attempt && check.status === "checked")
      check = {...check, findings:mergeFindings(check.findings,this.refusal.findings)};
    const findings = this.reviewFindings(check);
    const added = check.status === "checked" ? check.findings.filter(f=>!this.state.findings.some(previous=>previous.key===f.key) && !this.state.remembered?.includes(f.key)) : [];
    this.update({check,findings,newKeys:[...new Set([...this.state.newKeys,...added.map(f=>f.key)])]});
  }
  private reviewFindings(check:CheckState) {
    const first=this.session.firstReview;
    const cached=first?.operationId && check.status==="checking" ? first.findings : [];
    return mergeFindings(cached,this.session.local,this.sync,check.findings);
  }
  private checkDenied(error:{statusCode?:number;errorCode?:string;message:string}) {
    const reason = accessInterruption(error);
    if (reason) this.interrupt(reason,error.message);
    return !!reason;
  }
  private close() {
    this.lifetime.abort();
    this.checks.stop();
    this.session.close();
  }
  private interrupt(reason: PublicationInterruption["reason"], message:string) {
    const publicationId = this.state.watch ?? this.state.publication?.id;
    this.update({watch:null, busy:false, starting:false});
    this.lifetime.abort();
    this.checks.stop();
    this.session.interrupt({reason,message,publicationId});
  }
  private fail(result: {message: string; statusCode?: number; errorCode?:string}) {
    const reason = accessInterruption(result);
    if (reason) return this.interrupt(reason,result.message);
    this.update({error: result.message});
  }
  private stale(head: FormDraft) {
    this.session.controller.publicationConflict(head);
    this.close();
  }
  private async checkHead(signal: AbortSignal) {
    const result = await readHead(this.session.formId,this.session.scope).catch(toActionFailure<FormDraft>(unavailable));
    if (signal.aborted) return;
    if (Result.isError(result)) return this.fail(result);
    if (!sameObservation(result.value,this.session.head)) return this.stale(result.value);
    this.fail({message:"Could not verify which draft was compared. Run Checks again."});
  }
  private matchesDiff(diff:VersionedDraftComparison) {
    const {head} = this.session;
    return diff.eTag === `"${head.version}"` && sameObservation(head,{version:head.version,baselineToken:diff.baselineToken});
  }
  private async prepare(signal: AbortSignal) {
    const {formId, head} = this.session;
    this.update({step:"sheet", busy:true, error:"", publication:undefined, refused:false, conflict:undefined, diff:undefined, findings:[]});
    try {
      const [report, diff] = await Promise.all([readChecks(formId,this.session.scope), readComparison(formId,this.session.scope).catch(toActionFailure<VersionedDraftComparison>(unavailable))]);
      if (signal.aborted) return;
      if (Result.isError(report)) return this.fail(report);
      if (!sameObservation(head,{version:report.value.draftVersion, baselineToken:report.value.baselineToken})) return await this.checkHead(signal);
      this.sync = report.value.findings;
      const findings = this.reviewFindings(this.state.check);
      this.update({findings});
      if (Result.isError(diff)) return this.fail(diff);
      if (!this.matchesDiff(diff.value)) return await this.checkHead(signal);
      this.update({diff:diff.value});
    } catch { if (!signal.aborted) this.fail({message:unavailable}); }
    finally { if (!signal.aborted) this.update({busy:false}); }
  }
  private acknowledge(group:FindingGroup, checked:boolean) {
    if (this.lifetime.signal.aborted || this.state.step!=="sheet") return;
    if (this.session.firstReview && this.state.check.status==="checking") return;
    const current = groupFindings(this.state.findings).find(f=>f.id===group.id);
    if (!current || current.blocking) return;
    const displayed = new Map(group.members.map(f=>[f.key,consentValue(f)]));
    const members = current.members.filter(f=>current.keys.includes(f.key) && displayed.get(f.key)===consentValue(f));
    const seen = {...current,keys:members.map(f=>f.key)};
    const persisted = this.consent.record(members.filter(f=>!f.key.startsWith("export/check-incomplete:")),checked);
    this.reviewIncomplete(members,checked);
    const keys = this.confirmed(reviewedGroup(this.state.remembered ?? [],seen,checked));
    this.update({remembered:keys, newKeys:this.state.newKeys.filter(key=>!keys.includes(key))});
    if (!persisted) this.fail({message:"Could not save your review on this device. Check browser storage and review again."});
  }
  private reviewIncomplete(members:FormCheckFinding[],checked:boolean) {
    for (const member of members.filter(f=>f.key.startsWith("export/check-incomplete:"))) {
      if (checked && member.reviewToken) this.skipped.set(member.key,member.reviewToken);
      else this.skipped.delete(member.key);
    }
  }
  private canSubmit() {
    const {check,findings,remembered,diff,error,conflict} = this.state;
    if (this.session.firstReview && check.status!=="checked") return false;
    return navigator.onLine && !!diff && !error && !conflict && (check.status === "checking" || check.status === "checked") &&
      !needsReview(findings,remembered ?? []);
  }
  private async verifyReview(signal:AbortSignal) {
    const diff = await readComparison(this.session.formId,this.session.scope).catch(toActionFailure<VersionedDraftComparison>(unavailable));
    if (signal.aborted) return false;
    if (Result.isError(diff)) { this.fail(diff); return false; }
    if (!this.matchesDiff(diff.value)) { await this.checkHead(signal); return false; }
    return true;
  }
  private stillSaved() {
    const {controller,head} = this.session;
    if (!controller.isSaved || !sameObservation(controller.savedHead,head)) {
      this.fail({message:"The draft changed. Close the sheet and review the saved draft."});
      return false;
    }
    return navigator.onLine && !this.state.error;
  }
  private async start() {
    const {signal} = this.lifetime;
    if (signal.aborted || !this.readyToStart()) return;
    const reviewedFindings = this.state.findings;
    this.update({busy:true,error:""});
    try {
      if (!await this.verifyConsent(signal)) return;
      const confirmed = this.confirmed();
      this.update({remembered:confirmed});
      if (needsReview(reviewedFindings,confirmed)) return;
      const proofs=this.consent.proofs(confirmed,this.state.findings,this.skipped);
      this.update({starting:true});
      const request:StartPublicationRequest = { partials:{policy:"keep_all" as const}, note:this.state.note.trim() || undefined, acknowledgedFindings:[], acknowledgedFindingProofs:proofs };
      await this.submitReview(request,signal);
    } catch { if (!signal.aborted) this.fail({message:unavailable}); }
    finally { if (!signal.aborted) this.update({starting:false, busy:false}); }
  }
  private async verifyConsent(signal: AbortSignal) {
    const early = this.state.check.status === "checking";
    const skip = this.state.remembered?.find(key => key.startsWith("export/check-incomplete:"));
    if (!await this.verifyReview(signal)) return false;
    if (skip && (!await this.observeAttempt() || !this.state.remembered?.includes(skip))) return false;
    if (!early && !this.canSubmit()) return false;
    return !signal.aborted;
  }
  private checkAllowsAdmission() {
    return ["checking","checked"].includes(this.state.check.status) && !this.state.findings.some(f=>f.blocking);
  }
  private async submitReview(request: StartPublicationRequest, signal: AbortSignal) {
    if (signal.aborted || !this.stillSaved() || !this.checkAllowsAdmission()) return;
    const {formId, head, scope} = this.session;
    const response = await startPublication(formId, {version:head.version,baselineToken:head.baselineToken,scope}, request).catch(() => undefined);
    if (!signal.aborted) {
      await this.acceptStart(response, signal);
    }
  }
  private readyToStart() {
    return this.state.step === "sheet" && !this.state.busy && this.canSubmit();
  }
  private async acceptStart(response: Awaited<ReturnType<typeof startPublication>> | undefined, signal: AbortSignal) {
    if (!response) return this.uncertainStart(signal);
    const { result, stale } = response;
    if (stale) return this.stale(stale);
    if (Result.isError(result)) return lostAdmissionResponse(result) ? this.uncertainStart(signal) : this.startFailed(result);
    if (!matchesAdmission(result.value, this.session.formId, this.session.head)) return this.uncertainStart(signal);
    const first=this.session.firstReview;
    if (first) {
      if (!this.rememberFirstReceipt(result.value)) return this.uncertainStart(signal);
      first.settled({kind:"watch",operationId:result.value.id});
    }
    this.checks.stop();
    this.update({step:"publish", watch:result.value.id, publication:result.value,refused:false});
  }
  private async uncertainStart(signal: AbortSignal) {
    const message = await uncertainPublicationMessage(this.session.formId, this.session.scope);
    if (!signal.aborted) this.interrupt("unavailable", message);
  }
  private startFailed(error: {message:string; statusCode?:number; existingId?:string}) {
    if (error.statusCode === 409 && error.existingId) this.update({step:"publish", conflict:error.existingId});
    else this.fail(error);
  }
  read = async () => {
    const id = this.state.watch;
    if (!id || this.lifetime.signal.aborted) return null;
    return readPublication(this.session.formId,id,this.session.scope).catch(toActionFailure<FormPublication>(unavailable));
  };
  receive = (result: ResultType<FormPublication> | null) => {
    if (!result || !this.state.watch || this.lifetime.signal.aborted) return;
    if (Result.isError(result)) {
      const reason = pollInterruption(result);
      return reason ? this.interrupt(reason,result.message) : this.update({error:result.message});
    }
    const view = result.value;
    if (!this.isWatchedPublication(view))
      return this.interrupt("unavailable","The operation does not match the publication being watched.");
    this.update({publication:view, error:"", watch:isPublicationTerminal(view.status) ? null : view.id});
    if (view.status === "refused") this.refused(view);
    if (refreshAfterPublication(view)) void this.refreshHead();
  };
  private isWatchedPublication(view:FormPublication) {
    if (!isFormPublication(view, this.session.formId) || view.id !== this.state.watch) return false;
    if (!retainsCommitReceipt(commitIdentity(this.state.publication),view)) return false;
    if (this.state.step !== "competing") return matchesReviewedDraft(view,this.session.head) && this.rememberFirstReceipt(view);
    return this.matchesCompetingDraft(view);
  }
  private rememberFirstReceipt(view:FormPublication) {
    const first=this.session.firstReview;
    return !first || rememberFirstAdmission({id:this.session.formId,observation:{scope:this.session.scope,version:first.version}},view);
  }
  private matchesCompetingDraft(view:FormPublication) {
    if (this.competingDraft && this.competingDraft.version !== view.draftVersion) return false;
    const token = this.competingDraft?.baselineToken;
    if (view.draftVersion==="0" && token && view.baselineToken && token!==view.baselineToken) return false;
    this.competingDraft = {version:view.draftVersion,baselineToken:token ?? view.baselineToken};
    return true;
  }
  private refused(view: FormPublication) {
    if (this.state.step !== "publish") return;
    const report = view.findings?.findings ?? [];
    this.refusal = {attempt:this.checks.attempt, findings:report};
    this.sync = [];
    const check = this.checks.useReport(report);
    this.update({step:"sheet", refused:true, check, newKeys:[], remembered:persistentReviews(this.state.remembered ?? []),findings:mergeFindings(this.session.local,this.sync,report),
      error:this.refusalError(view, report)});
  }
  private refusalError(view:FormPublication, report:FormCheckFinding[]) {
    if (!sameObservation(this.session.head,{version:view.draftVersion,baselineToken:view.baselineToken})) return "These findings are for another draft version. Run Checks again for this draft.";
    return report.length ? "" : "Publication was refused without findings. Run Checks again.";
  }
  private async refreshHead() {
    const {signal} = this.lifetime;
    this.update({busy:true, error:""});
    try {
      const head = await readHead(this.session.formId,this.session.scope);
      if (Result.isError(head)) return this.refreshError(signal,head);
      // Completion belongs to the editor even if the respondent closes the dialog during this read.
      await this.session.controller.refreshPublishedHead(head.value);
      if (signal.aborted) return;
      this.update({observedVersion:head.value.version});
      if (this.state.step === "publish" && this.state.publication?.status === "completed")
        await this.announce(this.state.publication, head.value, signal);
    } catch { if (!signal.aborted) this.update({error:"Could not refresh the designer’s draft."}); }
    finally { if (!signal.aborted) this.update({busy:false}); }
  }
  private async announce(view:FormPublication,head:FormDraft,signal:AbortSignal) {
    const label=await publicationAnnouncement(view,this.session.scope,head.activeNumber);
    if (signal.aborted) return;
    this.session.published(label);
    this.close();
  }
  private refreshError(signal:AbortSignal,error:{message:string;errorCode?:string;statusCode?:number}) {
    if (!signal.aborted) this.fail(error);
  }
  private retry() {
    if (this.lifetime.signal.aborted || this.state.watch || this.state.busy) return;
    const publication = this.state.publication;
    if (refreshAfterPublication(publication)) return this.refreshHead();
    this.refreshCheck();
    return this.prepare(this.lifetime.signal);
  }
  private refreshCheck() {
    this.refusal = undefined;
    this.update({refused:false, newKeys:[], remembered:persistentReviews(this.state.remembered ?? [])});
    if (navigator.onLine) void this.checks.begin(true);
  }
  readonly actions = {
    close:() => this.close(),
    publish:() => this.start(), retry:() => this.retry(),
    watchConflict:() => {
      if (!this.state.conflict) return;
      this.checks.stop();
      this.update({step:"competing", watch:this.state.conflict, conflict:undefined, publication:undefined});
    },
    acknowledge:(group:FindingGroup, checked:boolean) => this.acknowledge(group,checked),
    reviewAgain:() => {
      if (!navigator.onLine || this.state.busy || this.state.watch || this.state.check.status === "checking") return;
      this.refreshCheck();
      if (this.sync.some(f=>missingReviewToken(f))) void this.prepare(this.lifetime.signal);
    },
    setNote:(note: string) => this.update({note}),
  };
}
