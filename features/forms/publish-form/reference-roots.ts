import { parseTree, type Node } from "jsonc-parser";
import type { FormCheckFinding } from "@/lib/endatix-api/forms/types";
import type { AudienceVariablePresets } from "@/lib/endatix-api/audience/types";
import type { ILintFinding } from "survey-core/linter";
import casing from "./reference-casing.json";

// SurveyReferenceRoots and UnknownReferenceCheck are the publication contract.
// The AST retains wire order, including duplicate or integer-like object keys.
const builtIns = "pageno pagecount questioncount correctedanswers correctanswers correctedanswercount incorrectedanswers incorrectanswers incorrectedanswercount locale panel row parentpanel prevpanel panelindex rowindex item self".split(" ");
const declarations = new Set(["pages", "elements", "templateElements", "calculatedValues"]);
const piped = /^(?:title|description|text|html|defaultValue|placeholder|url)$|(?:Text|Html)$/;
const expression = /^(?:expression|runExpression)$|(?:If|Expression)$/;
// .NET Regex character categories apply to UTF-16 code units, not astral scalars.
const reference = /\{((?![\u{10000}-\u{10FFFF}])[\p{L}\p{N}_$][^{}[\].\r\n]*)(?:[.[][^{}]*)?\}/gu;
const expressionTokens = new RegExp(`'(?:''|[^'])*'|"(?:""|[^"])*"|${reference.source}`, "gu");

function caseMap(ranges:number[][]) {
  const result = new Map<string,string>();
  for (const [first,last,stride,offset] of ranges) {
    for (let code = first; code <= last; code += stride) {
      result.set(String.fromCodePoint(code), String.fromCodePoint(code + offset));
    }
  }
  return (text:string) => Array.from(text, ch => result.get(ch) ?? ch).join("");
}
const lowerInvariant = caseMap(casing.lower);
const ordinalKey = caseMap(casing.ordinal);

function isDeclaration(name:string, collection:string) {
  return ((name === "name" || name === "valueName") && declarations.has(collection))
    || (name === "setToName" && collection === "triggers");
}

type Occurrence = { path:string; name:string; root:string };

function trimRoot(root: string) {
  // Match .NET whitespace: unlike String.trim(), this includes NEL and excludes BOM.
  let end = root.length;
  while (end > 0 && /\p{White_Space}/u.test(root[end - 1])) end--;
  return root.slice(0, end).replace(/^\p{White_Space}+/u, "");
}

class ReferenceRoots {
  private readonly known: Set<string>;
  private readonly references = new Map<string,{root:string;count:number}>();
  private readonly occurrences = new Map<string,{rootKey:string; remaining:number}>();

  constructor(declared:string[]) {
    this.known = new Set([...builtIns, ...declared].map(name => ordinalKey(name)));
  }

  private readonly count = (at:Occurrence) => {
    const root = lowerInvariant(trimRoot(at.root));
    const key = ordinalKey(root);
    const prior = this.references.get(key);
    if (prior) prior.count++;
    else this.references.set(key, {root,count:1});
    const occurrence = JSON.stringify([at.path,at.name]);
    const hit = this.occurrences.get(occurrence);
    if (hit) hit.remaining++;
    else this.occurrences.set(occurrence, {rootKey:key, remaining:1});
  };

  private readText(node:Node, path:string, tokens:RegExp) {
    if (node.type === "object") {
      for (const property of node.children ?? []) {
        const [name,value] = property.children!;
        this.readText(value, `${path}.${name.value}`, tokens);
      }
      return;
    }
    if (node.type !== "string") return;
    for (const match of String(node.value).matchAll(tokens)) {
      if (match[1] !== undefined) this.count({path, name:match[0].slice(1,-1).trim(), root:match[1]});
    }
  }

  private property(name:string, value:Node, location:{collection:string; path:string}) {
    const {collection,path} = location;
    if (value.type === "string" && isDeclaration(name, collection)) this.known.add(ordinalKey(value.value));
    else if (expression.test(name)) this.readText(value, path, expressionTokens);
    else if (piped.test(name)) this.readText(value, path, reference);
    else if (collection === "triggers" && name === "fromName" && value.type === "string") this.count({path,name:value.value,root:value.value});
    else this.visit(value, name, path);
  }

  private visit(node:Node, collection:string, path:string) {
    for (const [index,child] of (node.children ?? []).entries()) {
      if (node.type === "array") this.visit(child, collection, `${path}[${index}]`);
      else if (child.type === "property") {
        const [name,value] = child.children!;
        this.property(name.value, value, {collection,path:path ? `${path}.${name.value}` : name.value});
      }
    }
  }

  unknown(document:Node) {
    this.visit(document, "", "");
    for (const key of this.known) this.references.delete(key);
    return this.references.values();
  }

  consume(finding:ILintFinding) {
    // A normalized root can occur in both a binding and piped text. Only
    // consume a lint occurrence represented by a reported root at its own path.
    const at = JSON.stringify([finding.path,finding.messageData.name]);
    const hit = this.occurrences.get(at);
    if (!hit?.remaining || !this.references.has(hit.rootKey)) return false;
    hit.remaining--;
    return true;
  }
}

export function publicationReferences(json:string, presets?:AudienceVariablePresets | null) {
  const elements = presets?.definition.elements;
  const declared = Array.isArray(elements) ? elements.flatMap(e => typeof e?.name === "string" ? [e.name] : []) : [];
  const requiresAck = declared.length > 0;
  const document = parseTree(json);
  const scanner = new ReferenceRoots(declared);
  const unknown = document?.type === "object" ? scanner.unknown(document) : [];
  const findings = Array.from(unknown, (data): FormCheckFinding => ({
    key:`reference/unknown:${data.root}`, code:"reference/unknown", origin:"hub", data, path:{},
    severity:requiresAck ? "warning" : "info", requiresAck, blocking:false,
    message:`The survey refers to undeclared '${data.root}' ${data.count} time(s).`,
  }));
  return {findings, requiresAck, consume:(finding:ILintFinding) => scanner.consume(finding)};
}
