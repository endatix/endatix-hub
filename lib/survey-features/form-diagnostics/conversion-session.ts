import type { SurveyCreatorModel } from "survey-creator-core";
import { JSON_EDITOR_PLUGIN_NAME } from "../json-editor/json-editor-state";
import { equalDefinition } from "../survey-design/source-definition";
import { definitionSource, type DefinitionSource } from "../survey-design/definition-source";
import { reviewEmbeddedImages, replaceEmbeddedImages } from "./embedded-images";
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

const sessions = new WeakMap<DefinitionSource, ConversionSession>();

/** Image conversion on top of the Creator's DefinitionSource; uploads live as long as that source. */
export class ConversionSession {
  readonly uploads = new Map<string, string>();
  private readonly transfers = new Map<string, Promise<string>>();
  private undoPoint?: ReturnType<typeof applyImageEdit>;
  lastConversion?: ImageSnapshot;
  measuredChange?: ReturnType<typeof sizeChange>;
  readonly creator: SurveyCreatorModel;

  constructor(readonly definition: DefinitionSource) {
    this.creator = definition.creator;
    definition.onSettledUnchanged(() => {
      this.undoPoint = undefined;
      this.lastConversion = undefined;
    });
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
    const { projection, source } = this.definition.projectedSource();
    const inventory = matchEditorFields(
      this.creator,
      reviewEmbeddedImages(source),
    );
    return {
      source,
      projection,
      survey: this.creator.survey,
      revision: this.definition.revision,
      inventory,
      bytes: getUtf8ByteLength(JSON.stringify(source)),
      estimatedSavings: estimatedImageSavings(inventory),
    };
  }

  current(snapshot: ImageSnapshot) {
    return (
      definitionSource(this.creator) === this.definition &&
      this.creator.survey === snapshot.survey &&
      this.definition.revision === snapshot.revision &&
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
      if (stored) convertedBaseline ??= this.creator.JSON;
      this.definition.recordConversion(
        stored ? source : snapshot.source,
        stored ? convertedBaseline : snapshot.projection,
      );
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
}

/** The image conversion for the Creator's current DefinitionSource, or undefined when none is bound. */
export function conversionSession(creator: SurveyCreatorModel | null) {
  const definition = definitionSource(creator);
  if (!definition) return undefined;
  let session = sessions.get(definition);
  if (!session) {
    session = new ConversionSession(definition);
    sessions.set(definition, session);
  }
  return session;
}
