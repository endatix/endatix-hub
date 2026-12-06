"use client";

import { Model } from "survey-core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * The scope of the designer runtime. Supports form, template, and submission scopes.
 */
export type DesignerScope = {
  formId?: string;
  templateId?: string;
  submissionId?: string;
};

/**
 * The state of the designer runtime.
 */
export interface DesignerRuntimeState extends DesignerScope {
  definitionId?: string;
  canConvertImages?: boolean;
  canCreateListCopy?: boolean;
  formName?: string;
  folderId?: string | null;
  isPublic?: boolean;
  formIsEnabled?: boolean;
  surveyModel?: Model;
  formAccessJwt?: string;
  formAccessJwtExpiresAtUtc?: string;
}

/**
 * The context value of the designer runtime.
 */
export interface DesignerRuntimeContextValue
  extends Pick<DesignerRuntimeState, "definitionId" | "templateId" | "canConvertImages" | "canCreateListCopy"> {
  stateRef: React.RefObject<DesignerRuntimeState>;
  /** The same state as `stateRef`, for reads during render. */
  state: DesignerRuntimeState;
  /** Bumped on each updateState call so consumers can react to ref changes. */
  revision: number;
  updateState: (partial: Partial<DesignerRuntimeState>) => void;
}

/**
 * The context of the designer runtime.
 */
const DesignerRuntimeContext =
  createContext<DesignerRuntimeContextValue | null>(null);

/**
 * The props for the designer runtime provider.
 */
export interface DesignerRuntimeProviderProps {
  children: React.ReactNode;
  initialState: DesignerRuntimeState;
}

/**
 * The designer runtime provider. Used to provide the designer runtime context to the children components that expose Survey Creator management capabilities - form editor, template editor, submission viewer.
 */
export function DesignerRuntimeProvider({
  children,
  initialState,
}: Readonly<DesignerRuntimeProviderProps>) {
  const [state, setState] = useState<DesignerRuntimeState>(() => ({ ...initialState }));
  const stateRef = useRef<DesignerRuntimeState>(state);
  const [revision, setRevision] = useState(0);

  const updateState = useCallback((partial: Partial<DesignerRuntimeState>) => {
    stateRef.current = {
      ...stateRef.current,
      ...partial,
    };
    setState(stateRef.current);
    setRevision((current) => current + 1);
  }, []);
  useFollowPageProps(initialState, updateState);

  // Read during render, so they come from props, not the ref.
  const { definitionId, templateId, canConvertImages, canCreateListCopy } = initialState;
  const contextValue = useMemo(
    () => ({ stateRef, state, revision, updateState, definitionId, templateId, canConvertImages, canCreateListCopy }),
    [state, definitionId, templateId, canConvertImages, canCreateListCopy, revision, updateState],
  );

  return (
    <DesignerRuntimeContext.Provider value={contextValue}>
      {children}
    </DesignerRuntimeContext.Provider>
  );
}

/**
 * The page can send new props without a remount (a rename revalidates it). Values that changed
 * win, one commit after the props arrive; what only the runtime set stays.
 */
function useFollowPageProps(
  initialState: DesignerRuntimeState,
  updateState: (partial: Partial<DesignerRuntimeState>) => void,
) {
  const propsRef = useRef(initialState);
  useEffect(() => {
    const changed = changedFields(propsRef.current, initialState);
    propsRef.current = initialState;
    if (changed) {
      updateState(changed);
    }
  }, [initialState, updateState]);
}

/** The fields whose value differs, with the new value (undefined when `next` dropped it), or null. */
function changedFields(
  previous: DesignerRuntimeState,
  next: DesignerRuntimeState,
): Partial<DesignerRuntimeState> | null {
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]) as Set<keyof DesignerRuntimeState>;
  const changed = [...keys].filter((key) => !Object.is(previous[key], next[key]));
  return changed.length ? Object.fromEntries(changed.map((key) => [key, next[key]])) : null;
}

/**
 * The hook to use the designer runtime context.
 */
export function useDesignerRuntime(): DesignerRuntimeContextValue {
  const context = useContext(DesignerRuntimeContext);
  if (!context) {
    throw new Error(
      "useDesignerRuntime must be used within a DesignerRuntimeProvider",
    );
  }
  return context;
}

/**
 * The hook to use the optional designer runtime context.
 */
export function useOptionalDesignerRuntime(): DesignerRuntimeContextValue | null {
  return useContext(DesignerRuntimeContext);
}
