"use client";

import {
  ensureRuntimeFormAccessJwt,
  invalidateRuntimeFormAccessJwt,
} from "@/lib/form-runtime/form-access-jwt-orchestrator";
import { Model } from "survey-core";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  startTransition,
} from "react";

export interface FormRuntimeState {
  formId: string;
  /** Legacy access/submission token — only used when creating the form access JWT as invite link. */
  token?: string;
  tokenType?: string;
  submissionId?: string;
  /** This browser's cookie held the response, so a missing cookie means that it is gone. */
  isResponseKept?: boolean;
  /** Who opened the page; unknown without it. */
  respondentKey?: string;
  surveyModel?: Model;
  formAccessJwt?: string;
  formAccessJwtExpiresAtUtc?: string;
}

export interface FormRuntimeContextValue {
  stateRef: React.RefObject<FormRuntimeState>;
  updateState: (newState: Partial<FormRuntimeState>) => void;
  /** Returns a cached or freshly created form access JWT (non-throwing). */
  ensureFormAccessJwt: () => Promise<string | undefined>;
  /** Clears cached JWT so the next ensure creates a new one (e.g. after 401). */
  invalidateFormAccessJwt: () => void;
}

const FormRuntimeContext = createContext<FormRuntimeContextValue | null>(null);

export interface FormRuntimeProviderProps {
  children: React.ReactNode;
  initialState: FormRuntimeState;
}

export function FormRuntimeProvider({
  children,
  initialState,
}: Readonly<FormRuntimeProviderProps>) {
  const stateRef = useRef<FormRuntimeState>(initialState);

  const updateState = useCallback((newState: Partial<FormRuntimeState>) => {
    const { submissionId } = stateRef.current;
    stateRef.current = { ...stateRef.current, ...newState };
    // The form access names the response, so another response needs a new one.
    if (stateRef.current.submissionId !== submissionId) {
      invalidateRuntimeFormAccessJwt(stateRef.current);
    }
  }, []);

  const invalidateFormAccessJwt = useCallback(() => {
    startTransition(() => {
      invalidateRuntimeFormAccessJwt(stateRef.current);
    });
  }, []);

  const ensureFormAccessJwt = useCallback(async () => {
    return ensureRuntimeFormAccessJwt(stateRef.current);
  }, []);

  const contextValue = useMemo(() => {
    return {
      stateRef,
      updateState,
      ensureFormAccessJwt,
      invalidateFormAccessJwt,
    };
  }, [updateState, ensureFormAccessJwt, invalidateFormAccessJwt]);

  return (
    <FormRuntimeContext.Provider value={contextValue}>
      {children}
    </FormRuntimeContext.Provider>
  );
}

export const useFormRuntime = (): FormRuntimeContextValue => {
  const context = useContext(FormRuntimeContext);
  if (!context) {
    throw new Error("useFormRuntime must be used within a FormRuntimeProvider");
  }
  return context;
};

/**
 * Optional form runtime context value.
 * @returns Optional form runtime context value.
 */
export const useOptionalFormRuntime = (): FormRuntimeContextValue | null => {
  return useContext(FormRuntimeContext);
};
