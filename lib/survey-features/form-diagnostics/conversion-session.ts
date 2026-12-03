import type { SurveyCreatorModel } from "survey-creator-core";
import { Result } from "@/lib/result";
import { JSON_EDITOR_PLUGIN_NAME } from "../json-editor/json-editor-state";
import { reviewEmbeddedImages, replaceEmbeddedImages } from "./embedded-images";
import { equalDefinition, sourceWithEdits } from "./source-definition";
import { applyImageEdit, matchEditorFields } from "./image-conversion-edit";
import { getUtf8ByteLength } from "@/lib/utils/string-utils";
import { estimatedImageSavings, sizeChange } from "./definition-size";

export interface ImageSnapshot {
  source: object;
  projection: object;
  survey: SurveyCreatorModel["survey"];
  revision: number;
  bytes: number;
  estimatedSavings: number;
  inventory: ReturnType<typeof reviewEmbeddedImages>;
}

const REVIEW_AGAIN = "The definition changed. Review images again.";
const sessions = new WeakMap<SurveyCreatorModel, ConversionSession>();

interface EditorText {
  savedText: string;
  text: string;
}

interface SaveEcho {
  payload: object;
  projection: object;
  generation: number;
  echoed: boolean;
}

export class ConversionSession {
  readonly uploads = new Map<string, string>();
  private readonly transfers = new Map<string, Promise<string>>();
  private submitted?: SaveEcho;
  private lastSaved?: SaveEcho;
  private generation = 0;
  private revision = 0;
  private ambiguousBuffer = false;
  private readonly onModified = () => {
    this.revision++;
  };
  private undoPoint?: ReturnType<typeof applyImageEdit>;
  lastConversion?: ImageSnapshot;
  measuredChange?: ReturnType<typeof sizeChange>;

  constructor(
    readonly creator: SurveyCreatorModel,
    private source: object,
    private baseline: object,
  ) {
    creator.onModified?.add(this.onModified);
  }

  dispose() {
    this.creator.onModified?.remove(this.onModified);
  }

  async storeOnce(key: string, upload: () => Promise<string>) {
    const confirmed = this.uploads.get(key);
    if (confirmed) return confirmed;
    const pending = this.transfers.get(key);
    if (pending) return pending;
    const transfer = upload();
    this.transfers.set(key, transfer);
    try {
      const url = await transfer;
      this.uploads.set(key, url);
      return url;
    } finally { this.transfers.delete(key); }
  }

  review(): ImageSnapshot {
    if (this.ambiguousBuffer) throw new Error(REVIEW_AGAIN);
    const projection: object = this.creator.JSON;
    const source = sourceWithEdits(this.source, this.baseline, projection);
    const inventory = matchEditorFields(
      this.creator,
      reviewEmbeddedImages(source),
    );
    return {
      source,
      projection,
      survey: this.creator.survey,
      revision: this.revision,
      inventory,
      bytes: getUtf8ByteLength(JSON.stringify(source)),
      estimatedSavings: estimatedImageSavings(inventory),
    };
  }

  private sourceWithBuffer(buffer: EditorText) {
    const before = JSON.parse(buffer.savedText);
    const source = sourceWithEdits(this.source, this.baseline, before);
    return sourceWithEdits(source, before, JSON.parse(buffer.text));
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

  current(snapshot: ImageSnapshot) {
    return (
      sessions.get(this.creator) === this &&
      this.creator.survey === snapshot.survey &&
      this.revision === snapshot.revision &&
      this.creator.activeTab !== JSON_EDITOR_PLUGIN_NAME &&
      equalDefinition(this.creator.JSON, snapshot.projection)
    );
  }

  apply(snapshot: ImageSnapshot) {
    if (!this.current(snapshot)) return "stale";
    const source = replaceEmbeddedImages(
      snapshot.source,
      snapshot.inventory,
      this.uploads,
    );
    this.undoPoint = applyImageEdit(
      this.creator,
      { converted: source, review: snapshot.inventory },
      this.captureEdit(snapshot, source),
    );
    return "converted";
  }

  private captureEdit(snapshot: ImageSnapshot, source: object) {
    let convertedBaseline: object;
    const measurement = sizeChange(snapshot.bytes, getUtf8ByteLength(JSON.stringify(source)));
    return (stored: boolean) => {
      this.source = stored ? source : snapshot.source;
      if (stored) convertedBaseline ??= this.creator.JSON;
      this.baseline = stored ? convertedBaseline : snapshot.projection;
      this.generation++;
      this.lastConversion = stored ? snapshot : undefined;
      this.measuredChange = stored ? measurement : undefined;
    };
  }
  undo() {
    if (
      !this.undoPoint ||
      this.creator.undoRedoManager.peekTransaction(true) !== this.undoPoint
    )
      return false;
    this.creator.undo();
    return true;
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
    const payload = this.generation > 0 ? this.convertedPayload(projection, buffer) : projection;
    const request: SaveEcho = { payload, projection, generation: this.generation, echoed: false };
    this.submitted = request;
    return { payload, acknowledge: () => this.acknowledge(request) };
  }

  private convertedPayload(projection: object, buffer?: EditorText) {
    if (this.ambiguousBuffer || (!buffer && this.creator.activeTab === JSON_EDITOR_PLUGIN_NAME))
      throw new Error(REVIEW_AGAIN);
    return buffer ? this.sourceWithBuffer(buffer) : sourceWithEdits(this.source, this.baseline, projection);
  }

  private acknowledge(request: SaveEcho) {
    if (sessions.get(this.creator) !== this || request.generation !== this.generation) return false;
    const converted = request.generation > 0;
    if (converted && this.submitted !== request) return false;
    this.lastSaved = request;
    this.moveSource(request);
    const unchanged = !converted || this.creator.activeTab === JSON_EDITOR_PLUGIN_NAME ||
      equalDefinition(this.creator.JSON, request.projection);
    if (unchanged) {
      this.undoPoint = undefined;
      this.lastConversion = undefined;
    }
    return unchanged;
  }
}

export function bindConversionSource(
  creator: SurveyCreatorModel,
  source: object,
) {
  sessions.get(creator)?.dispose();
  sessions.set(creator, new ConversionSession(creator, source, creator.JSON));
}

export function unbindConversionSource(creator: SurveyCreatorModel) {
  sessions.get(creator)?.dispose();
  sessions.delete(creator);
}

export function conversionSession(creator: SurveyCreatorModel | null) {
  return creator ? sessions.get(creator) : undefined;
}

export function prepareDefinitionSave(
  creator: SurveyCreatorModel | null,
  validated: object,
  buffer?: EditorText,
): Result<ReturnType<ConversionSession["prepare"]>> {
  try {
    return Result.success(
      conversionSession(creator)?.prepare(validated, buffer) ?? {
        payload: validated,
        acknowledge: () => true,
      },
    );
  } catch {
    return Result.validationError(
      "Cannot safely match this edit to the converted definition. Review changes before saving.",
    );
  }
}
