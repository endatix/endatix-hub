import {expect,it} from "vitest";
import {ApiResult} from "@/lib/endatix-api/shared/api-result";
import type {FormPublicationCheck, FormCheckFinding} from "@/lib/endatix-api/forms/types";
import {matchesComparison,observedExportStatus,reviewedDiscard} from "../status-observation";
const observed={version:"0",baselineToken:"a".repeat(64),activeNumber:2};
const diff={publishedNumber:2,changes:[],eTag:'"0"',baselineToken:observed.baselineToken,liveTargetToken:"reviewed-live"};
const check:FormPublicationCheck={mode:"check",formId:"16",draftVersion:"0",baselineToken:observed.baselineToken,
  id:"42",requestedAt:"today",status:"checked",findings:{draftVersion:"0",contentHash:"draft",outcome:"pass",findings:[]}};

it("only offers a discard for the exact saved head, live version and target token",()=>{
  // Arrange & Act & Assert
  expect(reviewedDiscard(observed,diff)).toEqual({liveTarget:{publishedNumber:2,liveTargetToken:"reviewed-live"},count:0});
  for(const changed of [{publishedNumber:1},{publishedNumber:null},{eTag:'"1"'},{baselineToken:"b".repeat(64)},{liveTargetToken:"  "}]){
    expect(reviewedDiscard(observed,{...diff,...changed})).toBeUndefined();
  }
  expect(reviewedDiscard(observed)).toBeUndefined();
  expect(matchesComparison({version:"1"},{...diff,publishedNumber:null,eTag:'"1"'})).toBe(true);
});

it.each([
  [{formId:"17"},"Pending"],[{draftVersion:"1"},"Pending"],[{baselineToken:null},"Pending"],
  [{status:"queued"},"Checking…"],[{status:"checking"},"Checking…"],
  [{status:"failed"},"Could not complete check"],[{findings:null},"Could not complete check"],[{},"Checked"],
] as const)("reports only the observed check for the current draft (%j)",(change,label)=>{
  expect(observedExportStatus(ApiResult.success({...check,...change}),observed,"16")).toBe(label);
});

it("distinguishes a missing check from an unreadable result and does not label incomplete coverage as checked",()=>{
  // Act & Assert
  expect(observedExportStatus(undefined,observed,"16")).toBe("Pending");
  expect(observedExportStatus(ApiResult.serverError("Missing",{statusCode:404}),observed,"16")).toBe("Pending");
  expect(observedExportStatus(ApiResult.serverError("Offline",{statusCode:503}),observed,"16")).toBe("Unavailable");
  const finding:FormCheckFinding={key:"export/one",code:"export/name-collision",severity:"warning",requiresAck:true,blocking:false,origin:"server",message:"Review",path:{}};
  for(const [code,status] of [["export/name-collision","Needs review"],["export/check-incomplete","Could not complete check"],["reference/unknown","Checked"]]){
    const findings={draftVersion:"0",contentHash:"draft",outcome:"warn" as const,findings:[{...finding,code}]};
    expect(observedExportStatus(ApiResult.success({...check,findings}),observed,"16")).toBe(status);
  }
});
