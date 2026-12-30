import {
  MonacoJsonEditorModel,
  TabJsonEditorMonacoPlugin,
  TabJsonEditorTextareaPlugin,
  TextareaJsonEditorModel,
  type JsonEditorBaseModel,
  type SurveyCreatorModel,
} from "survey-creator-core";
import { monacoThemeName } from "@/lib/monaco/monaco-theme";
import { refuseLongNumbers } from "./long-number-errors";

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

// Outside the class: the textarea activates inside its constructor, before fields exist.
const activated = new WeakSet<object>();
const toOpen = new WeakMap<object, string>();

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

function withOpenText<TBase extends JsonEditorModelClass>(Base: TBase) {
  abstract class OpensText extends Base {
    /** Puts `text` in the editor as an unsaved edit, once the editor exists. */
    openText(text: string) {
      if (activated.has(this)) this.text = text;
      else toOpen.set(this, text);
    }
    onPluginActivate() {
      super.onPluginActivate();
      activated.add(this);
      const text = toOpen.get(this);
      if (text === undefined) return;
      this.text = text;
      // React strict mode starts the editor twice in one go, and the second start writes the draft.
      queueMicrotask(() => toOpen.delete(this));
    }
  }
  return OpensText;
}

/** Creator's Monaco model, with the Hub theme in place of Creator's stock `vs-dark`. */
export class HubMonacoJsonEditorModel extends withOpenText(
  withEditListeners(MonacoJsonEditorModel),
) {
  protected getEditorOptions() {
    return {
      ...super.getEditorOptions(),
      theme: monacoThemeName(this.creator.preferredColorPalette),
    };
  }
}

/** Creator's textarea, the JSON tab when Monaco failed to load. */
export class HubTextareaJsonEditorModel extends withOpenText(
  withEditListeners(TextareaJsonEditorModel),
) {}

refuseLongNumbers(HubMonacoJsonEditorModel);
refuseLongNumbers(HubTextareaJsonEditorModel);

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

function isHubModel(model: JsonEditorBaseModel) {
  return (
    model instanceof HubMonacoJsonEditorModel ||
    model instanceof HubTextareaJsonEditorModel
  );
}

/** Subscribes to a JSON tab model's text changes; undefined for a model the Hub did not create. */
export function onJsonModelEdit(
  model: JsonEditorBaseModel,
): ((listener: JsonEditListener) => () => void) | undefined {
  return isHubModel(model) ? (listener) => model.onEdit(listener) : undefined;
}

export function openModelText(model: JsonEditorBaseModel, text: string) {
  if (isHubModel(model)) model.openText(text);
}
