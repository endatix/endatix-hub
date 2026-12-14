import {
  MonacoJsonEditorModel,
  TabJsonEditorMonacoPlugin,
  TabJsonEditorTextareaPlugin,
  TextareaJsonEditorModel,
  type JsonEditorBaseModel,
  type SurveyCreatorModel,
} from "survey-creator-core";
import { monacoThemeName } from "@/lib/monaco/monaco-theme";

export type JsonEditListener = () => void;

/** Creator's models call onTextChanged on every text change, from the editor or from setText. */
class EditListeners {
  private readonly listeners = new Set<JsonEditListener>();
  add(listener: JsonEditListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  fire() {
    for (const listener of this.listeners) listener();
  }
}

// TypeScript requires a mixin base to take `...args: any[]`.
type JsonEditorModelClass = abstract new (
  ...args: any[]
) => JsonEditorBaseModel;

/** Adds `onEdit` to a Creator JSON editor model: listeners run on every text change. */
function withEditListeners<TBase extends JsonEditorModelClass>(Base: TBase) {
  abstract class WithEditListeners extends Base {
    // Creator's constructor may already set the text, before this field exists.
    private edits?: EditListeners;
    onEdit(listener: JsonEditListener) {
      this.edits ??= new EditListeners();
      return this.edits.add(listener);
    }
    protected onTextChanged() {
      super.onTextChanged();
      this.edits?.fire();
    }
  }
  return WithEditListeners;
}

/** Creator's Monaco model, with the Hub theme in place of Creator's stock `vs-dark`. */
export class HubMonacoJsonEditorModel extends withEditListeners(
  MonacoJsonEditorModel,
) {
  protected getEditorOptions() {
    return {
      ...super.getEditorOptions(),
      theme: monacoThemeName(this.creator.preferredColorPalette),
    };
  }
}

/** Creator's textarea, the JSON tab when Monaco failed to load. */
export class HubTextareaJsonEditorModel extends withEditListeners(
  TextareaJsonEditorModel,
) {}

export class HubMonacoJsonPlugin extends TabJsonEditorMonacoPlugin {
  protected createModel(creator: SurveyCreatorModel): JsonEditorBaseModel {
    return new HubMonacoJsonEditorModel(creator);
  }
}

export class HubTextareaJsonPlugin extends TabJsonEditorTextareaPlugin {
  protected createModel(creator: SurveyCreatorModel): JsonEditorBaseModel {
    return new HubTextareaJsonEditorModel(creator);
  }
}

/** Subscribes to a JSON tab model's text changes; undefined for a model the Hub did not create. */
export function onJsonModelEdit(
  model: JsonEditorBaseModel,
): ((listener: JsonEditListener) => () => void) | undefined {
  if (
    model instanceof HubMonacoJsonEditorModel ||
    model instanceof HubTextareaJsonEditorModel
  ) {
    return (listener) => model.onEdit(listener);
  }
  return undefined;
}
