"use client";

import { useMemo, type ReactNode } from "react";
import {
  ImageUploadContext,
  StoreImageError,
  type StoreImage,
} from "@/lib/survey-features/rich-text/ui/image-upload-context";
import { OriginalImageUploadContext } from "@/lib/survey-features/form-diagnostics/original-image-upload-context";
import { Result } from "@/lib/result";
import type { ContentItemType } from "../types";
import {
  uploadContentFiles,
  type ContentUploadConfig,
} from "../use-cases/upload/upload-handler.factory";
import {
  BLOCKED_BY_SCAN,
  SIGN_IN_TO_UPLOAD,
  UPLOAD_URL_REJECTED,
} from "../use-cases/upload/upload-errors";
import { FILE_EXTENSION_REQUIRED } from "../utils";
import { useAssetStorage } from "./asset-storage.context";
import { RichTextImageDisplay } from "./rich-text-image-display";
import type { SurveyCreatorModel } from "survey-creator-core";
import { ChoiceImageSettings } from "@/lib/survey-features/rich-text/ui/choice-image-settings";

// Other failure messages can carry the storage provider's response body.
const AUTHOR_REASONS = [SIGN_IN_TO_UPLOAD, UPLOAD_URL_REJECTED, BLOCKED_BY_SCAN, FILE_EXTENSION_REQUIRED];

function storeFailure(message: string) {
  const reason = AUTHOR_REASONS.find(known => message.includes(known));
  return reason ? new StoreImageError(reason) : new Error(message);
}

function storeImage(config: ContentUploadConfig): StoreImage {
  return async (file) => {
    const result = await uploadContentFiles(config, [file]);
    if (Result.isError(result)) throw storeFailure(result.message);
    return result.value[0].url;
  };
}

interface CreatorImageStorageProps {
  creator?: SurveyCreatorModel;
  itemId: string;
  itemType: ContentItemType;
  children: ReactNode;
}

function useStoreImage({ itemId, itemType }: CreatorImageStorageProps) {
  const { config } = useAssetStorage();
  const enabled = config?.isEnabled;
  const resize = Boolean(config?.imageConfig?.isResizeEnabled);
  return useMemo(
    () =>
      enabled
        ? storeImage({
            itemId,
            itemType,
            questionName: "rich-text",
            isResizeEnabled: resize,
          })
        : null,
    [enabled, itemId, itemType, resize],
  );
}

export function CreatorImageStorage(props: Readonly<CreatorImageStorageProps>) {
  const store = useStoreImage(props);
  const { itemId, itemType } = props;
  const original = useMemo(
    () => store && storeImage({ itemId, itemType, questionName: "embedded-images", isResizeEnabled: false }),
    [itemId, itemType, store],
  );
  return (
    <OriginalImageUploadContext.Provider value={original}>
      <ImageUploadContext.Provider value={store}>
        <RichTextImageDisplay>
          {props.creator ? <ChoiceImageSettings creator={props.creator} PreviewDisplay={RichTextImageDisplay}>{props.children}</ChoiceImageSettings> : props.children}
        </RichTextImageDisplay>
      </ImageUploadContext.Provider>
    </OriginalImageUploadContext.Provider>
  );
}
