import type { ModifiedEvent, SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { JSON_EDITOR_PLUGIN_NAME } from "../json-editor/json-editor-state";
import {
  missingQuestionTypesOf,
  missingQuestionTypesOfCanvas,
} from "./missing-question-types";
import { hasUnknown } from "./own-unknown";
import { CanvasProof } from "./reads-as-canvas";
import { equalDefinition, sourceWithEdits, sourceWithKnownEdits, withAllUnknown } from "./source-definition";

const REVIEW_AGAIN = "The definition changed. Review images again.";
const sources = new WeakMap<SurveyCreatorModel, DefinitionSource>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const richTextProperties = new Set(["title", "description", "text"]);

const IMAGE_TAG_START = /<img\b/gi;

/** Each `<img ...>` up to its first `>`. Read by hand: one regular expression is slow on very large text. */
function imageTags(text: string) {
  const tags: string[] = [];
  let end = 0;
  for (const { index } of text.matchAll(IMAGE_TAG_START)) {
    if (index < end) continue;
    const close = text.indexOf(">", index);
    if (close < 0) break;
    end = close + 1;
    tags.push(text.slice(index, end));
  }
  return tags;
}

function inlineImages(value: unknown) {
  const texts: [string, unknown][] = value && typeof value === "object" ? Object.entries(value) : [["default", value]];
  const tags = texts
    .map(([locale, text]) => [locale, typeof text === "string" ? imageTags(text) : []] as const)
    .filter(([, images]) => images.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(tags);
}

/** The rich-text editor rewrites an image tag it edits; Creator would drop source values it does not project. */
function editsInlineImage(event: ModifiedEvent) {
  return event.type === "PROPERTY_CHANGED" && richTextProperties.has(event.name ?? "") &&
    inlineImages(event.newValue) !== inlineImages(event.oldValue);
}

/** The canvas does not show every question of the survey, so nothing from it may be saved. */
export class MissingQuestionTypesError extends Error {
  constructor(types: readonly string[]) {
    super(
      `Nothing is saved: this form uses custom questions that are not loaded (${types.join(", ")}).`,
    );
  }
}

/** `undefined` when the edits cannot be matched. */
function orUndefined<T>(merge: () => T): T | undefined {
  try {
    return merge();
  } catch {
    return undefined;
  }
}

export interface EditorText {
  savedText: string;
  text: string;
}

interface SaveEcho {
  payload: object;
  projection: object;
  generation: number;
  sourced: boolean;
  imageEdits: number;
  echoed: boolean;
}

/**
 * The stored definition behind one Creator load: the authored source, the canvas
 * projection it was matched against, and every Save's echo.
 */
export class DefinitionSource {
  private submitted?: SaveEcho;
  private lastSaved?: SaveEcho;
  /** The source as the Creator reads it. */
  private baseline: object;
  private proof: CanvasProof;
  private generation = 0;
  private modifications = 0;
  private ambiguousBuffer = false;
  private imageEdits = 0;
  private savedImageEdits = 0;
  private staysWhole = false;
  /** The Creator dropped properties or elements of the source that it does not know. */
  private readonly dropsUnknown: boolean;
  /** Types the canvas left out. */
  readonly missingTypes: readonly string[];
  private readonly settledUnchanged: (() => void)[] = [];
  private readonly onModified = (_: SurveyCreatorModel, event: ModifiedEvent) => {
    this.modifications++;
    if (editsInlineImage(event)) this.imageEdits++;
  };

  constructor(
    readonly creator: SurveyCreatorModel,
    private source: object,
    { keepUnknown = false } = {},
  ) {
    this.baseline = creator.JSON;
    this.proof = new CanvasProof({ saved: source, canvas: this.baseline });
    this.dropsUnknown = keepUnknown && !!creator.survey.jsonErrors?.length;
    this.missingTypes = missingQuestionTypesOf(creator, source);
    creator.onModified?.add(this.onModified);
  }

  get revision() {
    return this.modifications;
  }

  dispose() {
    this.creator.onModified?.remove(this.onModified);
  }

  /** The canvas projection and the source with its edits replayed. */
  projectedSource() {
    if (this.ambiguousBuffer) throw new Error(REVIEW_AGAIN);
    const projection: object = this.creator.JSON;
    return { projection, source: this.withEdits(this.source, this.baseline, projection) };
  }

  /**
   * The source with its edits replayed, once the canvas alone would lose values of it; throws when they cannot be matched.
   * An autosave asks at every edit. From then on it stays whole, also after `acknowledge`: the stored draft keeps those values.
   */
  wholeSurvey(): object | undefined {
    this.refuseIfQuestionsAreMissing(() => this.creator.JSON);
    this.staysWhole ||= this.isSourced;
    if (this.isSourced) return this.projectedSource().source;
    return this.withUnknown(() => this.projectedSource().source);
  }

  private refuseIfQuestionsAreMissing(projection: () => object) {
    // Reading the canvas serializes the whole survey, and an autosave asks at every edit.
    // A column type pasted on the JSON tab came after the bind, so what is saved is checked too.
    const types = this.missingTypes.length
      ? this.missingTypes
      : missingQuestionTypesOfCanvas(this.creator, projection);
    if (types.length) throw new MissingQuestionTypesError(types);
  }

  /** The survey as it was put on the canvas, with the edits saved since. */
  get authored() {
    return this.source;
  }

  /** What `merge` makes, to keep what the Creator dropped; `undefined` when that cannot be matched, which must not hold the edit back. */
  private withUnknown(merge: () => object) {
    return this.dropsUnknown ? orUndefined(merge) : undefined;
  }

  private withEdits(source: object, baseline: object, edited: object) {
    const shown = orUndefined(() => this.proof.asShown(this.replay(source, baseline, edited), edited, this.isSourced));
    if (shown) return shown;
    // The canvas shows all of a source without unknown values, so saving the canvas loses nothing.
    if (this.generation > 0 || hasUnknown(source)) throw new Error(REVIEW_AGAIN);
    return edited;
  }

  private replay(source: object, baseline: object, edited: object) {
    // A converted draft that would lose something unknown needs a review instead.
    if (this.isSourced) return sourceWithEdits(source, baseline, edited, withAllUnknown);
    return (this.dropsUnknown ? sourceWithKnownEdits : sourceWithEdits)(source, baseline, edited);
  }

  private get isSourced() {
    return this.staysWhole || this.generation > 0 || this.imageEdits > this.savedImageEdits;
  }

  /** A conversion (or its undo/redo) replaced the source the canvas projects. */
  recordConversion(source: object, baseline: object) {
    this.source = source;
    this.baseline = baseline;
    // The canvas was edited, not opened from this source.
    this.proof = new CanvasProof();
    this.generation++;
  }

  /** Called when a Save settles with the canvas unchanged since it was submitted. */
  onSettledUnchanged(listener: () => void) {
    this.settledUnchanged.push(listener);
  }

  private sourceWithBuffer(buffer: EditorText) {
    const before = JSON.parse(buffer.savedText);
    const source = this.withEdits(this.source, this.baseline, before);
    return this.withEdits(source, before, JSON.parse(buffer.text));
  }

  acceptEditorText(buffer: EditorText) {
    try {
      const source = this.sourceWithBuffer(buffer);
      this.baseline = this.creator.JSON;
      this.source = source;
      this.ambiguousBuffer = false;
    } catch {
      this.ambiguousBuffer = true;
    }
  }

  consumeSaveEcho(source: object) {
    // Revalidation of a successful write can arrive after a later Save has started or failed.
    const echo = [this.lastSaved, this.submitted].find(
      request => request && !request.echoed && equalDefinition(request.payload, source),
    );
    if (!echo) return false;
    echo.echoed = true;
    if (echo.generation === 0 && this.generation === 0) this.moveSource(echo);
    return true;
  }

  private moveSource(request: SaveEcho) {
    this.source = request.payload;
    this.baseline = request.projection;
  }

  /** Records every Save, so its revalidated echo never reloads the Creator. */
  prepare(projection: object, buffer?: EditorText) {
    this.refuseIfQuestionsAreMissing(() => projection);
    const sourced = this.isSourced;
    const merge = () => this.sourcedPayload(projection, buffer);
    const payload = sourced ? merge() : (this.withUnknown(merge) ?? projection);
    const request: SaveEcho = {
      payload, projection, generation: this.generation, sourced, imageEdits: this.imageEdits, echoed: false,
    };
    this.submitted = request;
    return { payload, acknowledge: () => this.acknowledge(request) };
  }

  private sourcedPayload(projection: object, buffer?: EditorText) {
    if (this.ambiguousBuffer || (!buffer && this.creator.activeTab === JSON_EDITOR_PLUGIN_NAME))
      throw new Error(REVIEW_AGAIN);
    return buffer ? this.sourceWithBuffer(buffer) : this.withEdits(this.source, this.baseline, projection);
  }

  private acknowledge(request: SaveEcho) {
    if (sources.get(this.creator) !== this || request.generation !== this.generation) return false;
    const converted = request.sourced;
    if (converted && this.submitted !== request) return false;
    this.lastSaved = request;
    this.moveSource(request);
    this.savedImageEdits = Math.max(this.savedImageEdits, request.imageEdits);
    const unchanged = !converted || this.creator.activeTab === JSON_EDITOR_PLUGIN_NAME ||
      equalDefinition(this.creator.JSON, request.projection);
    if (unchanged) this.settledUnchanged.forEach(listener => listener());
    return unchanged;
  }
}

export function bindDefinitionSource(
  creator: SurveyCreatorModel,
  source: object,
  /** `keepUnknown`: saves keep what the Creator does not know of the source, when an edit can be matched to it. */
  options?: { keepUnknown?: boolean },
) {
  sources.get(creator)?.dispose();
  sources.set(creator, new DefinitionSource(creator, source, options));
  changed();
}

/** Calls `listener` whenever a creator gets or loses its source. */
export function subscribeDefinitionSources(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function unbindDefinitionSource(creator: SurveyCreatorModel) {
  sources.get(creator)?.dispose();
  sources.delete(creator);
  changed();
}

export function definitionSource(creator: SurveyCreatorModel | null) {
  return creator ? sources.get(creator) : undefined;
}

export function prepareDefinitionSave(
  creator: SurveyCreatorModel | null,
  validated: object,
  buffer?: EditorText,
): Result<ReturnType<DefinitionSource["prepare"]>> {
  try {
    return Result.success(
      definitionSource(creator)?.prepare(validated, buffer) ?? {
        payload: validated,
        acknowledge: () => true,
      },
    );
  } catch (error) {
    if (error instanceof MissingQuestionTypesError)
      return Result.validationError(error.message);
    return Result.validationError(
      "Cannot safely match this edit to the converted definition. Review changes before saving.",
    );
  }
}
