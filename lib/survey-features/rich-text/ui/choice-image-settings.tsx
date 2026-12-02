import { Fragment, useEffect, useReducer, type ComponentType, type ReactNode } from "react";
import type { SurveyCreatorModel } from "survey-creator-core";
import { bindChoiceGridImages } from "./choice-grid-images";
import { ImageSettingsDialog } from "./image-settings-dialog";
import { OpenImageSettings, type ImageTarget } from "./image-settings-target";

interface Props { creator: SurveyCreatorModel; children: ReactNode; PreviewDisplay?: ComponentType<{children: ReactNode}> }

interface Opened { target: ImageTarget | null; key: number }

function reopen({ key }: Opened, target: ImageTarget | null): Opened {
  return { target, key: target ? key + 1 : key };
}

export function ChoiceImageSettings({ creator, children, PreviewDisplay = Fragment }: Readonly<Props>) {
  const [{ target, key }, open] = useReducer(reopen, { target: null, key: 0 });
  useEffect(() => bindChoiceGridImages(creator, open), [creator]);
  return <OpenImageSettings.Provider value={open}>
    {children}
    {target && <ImageSettingsDialog key={key} target={target} PreviewDisplay={PreviewDisplay} close={() => open(null)} />}
  </OpenImageSettings.Provider>;
}
