import { expect, it } from "vitest";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import { acknowledgedFindings, needsReview, isPublicationTerminal, mergeFindings } from "../publication-run";
import { localFindings } from "../local-findings";

const warning: FormCheckFinding = {
  key: "export/name:date",
  code: "export/name",
  severity: "warning",
  blocking: false,
  requiresAck: true,
  origin: "server",
  path: {},
  message: "Review the export name.",
};

it("reopens Checks for a new warning and never skips a blocker with a remembered key", () => {
  // Arrange
  const reviewed = [warning.key];
  const blocker = { ...warning, blocking: true, requiresAck: false };
  // Act & Assert
  expect(needsReview([warning], reviewed)).toBe(false);
  expect(
    needsReview([{ ...warning, key: "export/name:amount" }], reviewed),
  ).toBe(true);
  expect(needsReview([blocker], reviewed)).toBe(true);
  expect(needsReview(mergeFindings([blocker], [warning]), reviewed)).toBe(true);
  expect(needsReview([], [])).toBe(false);
});

it("groups unknown references by root and requires review when variables are declared", () => {
  // Arrange
  const json = JSON.stringify({elements:[
    {type:"text",name:"one",visibleIf:"{role} = 1"}, {type:"text",name:"two",title:"Hello {role}"},
  ]});
  const declared = {definition:{elements:[{type:"text", name:"city"}]},presets:[],totalPresets:0};
  // Act
  const withoutVariables = localFindings(json).filter(f => f.code === "reference/unknown");
  const withVariables = localFindings(json, declared).filter(f => f.code === "reference/unknown");
  // Assert
  expect(withoutVariables).toMatchObject([{key:"reference/unknown:role",severity:"info",requiresAck:false}]);
  expect(withVariables).toMatchObject([{key:"reference/unknown:role",severity:"warning",requiresAck:true}]);
  expect(needsReview(withVariables, ["seen:lint:reference/unknown:role"])).toBe(true);
});

it("uses literal invariant root keys for dotted, indexed, repeated and distinct piped references", () => {
  const title = "{Host.team} {HOST  [0]} {Rate%2F} {Rate/} {Sales ~ East} {ΣΟΣ} {İnfo}";
  const findings = localFindings(JSON.stringify({elements:[{type:"text",name:"one",title}]}));
  expect(findings.filter(f => f.code === "reference/unknown").map(f => f.key)).toEqual([
    "reference/unknown:host", "reference/unknown:rate%2f", "reference/unknown:rate/",
    "reference/unknown:sales ~ east", "reference/unknown:σοσ", "reference/unknown:İnfo",
  ]);
});

it.each([
  {title:"{role-unwrapped} {role}", pairs:[["role-unwrapped",1],["role",1]]},
  {title:"{Σ} {ς} {rate/} {rate%2F}", pairs:[["σ",2],["rate/",1],["rate%2f",1]]},
  {title:"{ς} {Σ} {ß} {SS}", pairs:[["ς",2],["ß",1],["ss",1]]},
  {title:"{İ} {i} {ſ} {s} {ı} {I} {ᾀ} {ᾈ}", pairs:[["İ",1],["i",2],["ſ",1],["s",1],["ı",1],["ᾀ",2]]},
  {title:"{𐐀root} {q𐐀} {q𐐨}", pairs:[["q𐐨",2]]},
])("counts the authored roots of $title in first-seen order", ({title,pairs}) => {
  const findings = localFindings(JSON.stringify({elements:[{type:"text",name:"q",title}]}));
  expect(findings.filter(f => f.key.startsWith("reference/unknown:"))
    .map(f => [f.key, f.data])).toEqual(pairs.map(([root,count]) => [`reference/unknown:${root}`,{root,count}]));
});

it("does not hide an unmatched token beside the same normalized name in the same property", () => {
  const doc = {elements:[{type:"text",name:"q",title:"{role} { role }"}]};
  const findings = localFindings(JSON.stringify(doc)).filter(f => f.code === "reference/unknown");
  expect(findings.map(f => [f.key,f.data])).toEqual([
    ["reference/unknown:role",{root:"role",count:1}],
    ["lint:reference/unknown:role",{root:"role",count:1}],
  ]);
});

it("compares names against declarations by ordinal case, without lowercasing the declared names first", () => {
  const doc = {title:"{Σ} {Kelvin} {SS} {q} {pageNo}", elements:[
    {name:"ς",type:"text"}, {name:"Kelvin",type:"text"}, {name:"ß",type:"text"}, {name:"Q",type:"text"},
  ]};
  const refs = localFindings(JSON.stringify(doc)).filter(f => f.key.startsWith("reference/unknown:"));
  expect(refs.map(f => f.data)).toEqual([{root:"kelvin",count:1},{root:"ss",count:1}]);
});

it("keeps the linter's warning when the scanned token produced no publication finding", () => {
  const doc = {title:"{role}",elements:[{name:"q",type:"text"}],triggers:[{type:"setvalue",setToName:"role",expression:"{q} = 1"}]};
  const properties = {definition:{elements:[{name:"city",type:"text"}]},presets:[],totalPresets:0};
  expect(localFindings(JSON.stringify(doc),properties).filter(f => f.code === "reference/unknown"))
    .toMatchObject([{key:"lint:reference/unknown:role",requiresAck:true}]);
});

it("walks localized strings in wire order, skips quoted expression literals, and removes later declarations", () => {
  const json = `{"title":{"10":"{ς}","2":"{Σ}"},"elements":[{"name":"q","type":"text","visibleIf":"{q} = '{ignore}' and {Role-unwrapped} = 1"}],
    "triggers":[{"type":"copyvalue","fromName":"Dept.Name","setToName":"Role-unwrapped"}]}`;
  const roots = localFindings(json).filter(f => f.code === "reference/unknown");
  expect(roots.map(f => [f.key,f.data])).toEqual([
    ["reference/unknown:ς",{root:"ς",count:2}],["reference/unknown:dept.name",{root:"dept.name",count:1}],
    ["lint:reference/unknown:role",{root:"role",count:1}],
  ]);
});

it("retains independent lint and uses the server's severity for a matching grouped root", () => {
  const json = JSON.stringify({elements:[{type:"radiogroup",name:"one",title:"Hello {Role}",choices:["same","same"]}]});
  const findings = localFindings(json, {definition:{elements:[]},presets:[],totalPresets:0});
  const local = findings.find(f => f.key === "reference/unknown:role")!;
  const independent = findings.find(f => f.code === "choices/duplicate")!;
  expect(local).toMatchObject({severity:"info",requiresAck:false});
  expect(independent.key).toMatch(/^lint:choices\/duplicate:/);
  const server = {...local, origin:"server" as const, severity:"warning" as const, requiresAck:true};
  const merged = mergeFindings([server],findings);
  expect(merged).toEqual([server,independent]);
  expect(acknowledgedFindings(["seen:reference/unknown:role","reference/unknown:roles",independent.key],merged)).toEqual([independent.key]);
  const blocker = {...server, severity:"error" as const,blocking:true,requiresAck:false};
  expect(needsReview(mergeFindings(findings,[blocker]),[server.key,independent.key])).toBe(true);
});

it.each([false, true])("preserves unmatched binding lint separately from the same scanned root (declared: %s)", declared => {
  const doc = {elements:[
    {name:"one",type:"text",title:{default:"{missingFlag} {role-unwrapped}"},bindings:{visible:"missingFlag"}},
    {name:"two",type:"text",bindings:{visible:"missingFlag"}},
  ]};
  const properties = {definition:{elements:[{name:"city",type:"text"}]},presets:[],totalPresets:0};
  const findings = localFindings(JSON.stringify(doc),declared ? properties : null).filter(f => f.code === "reference/unknown");
  expect(findings.map(f => f.key)).toEqual([
    "reference/unknown:missingflag","reference/unknown:role-unwrapped","lint:reference/unknown:missingflag",
  ]);
  expect(findings.every(f => f.requiresAck === declared && f.severity === (declared ? "warning" : "info"))).toBe(true);
  expect(findings.at(-1)?.data).toEqual({root:"missingflag",count:2});
  expect(needsReview(findings, ["reference/unknown:missingflag","reference/unknown:role-unwrapped"])).toBe(declared);
  expect(acknowledgedFindings(findings.map(f => f.key),findings)).toEqual(declared
    ? ["reference/unknown:missingflag","reference/unknown:role-unwrapped"] : []);
});

it("keeps polling after published and stops at the server's final disposition", () => {
  // Act & Assert
  expect(isPublicationTerminal("published")).toBe(false);
  for (const status of ["completed", "failed", "refused"] as const)
    expect(isPublicationTerminal(status)).toBe(true);
});

it.each(["null", "[]"])("can still merge the server's blockers when the linter cannot inspect %s", json => {
  // Arrange & Act
  const findings = localFindings(json);
  // Assert
  expect(findings).toMatchObject([{blocking:true, requiresAck:false}]);
  expect(needsReview(findings, findings.map(f => f.key))).toBe(true);
});
