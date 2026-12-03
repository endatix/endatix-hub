import { useContext, useLayoutEffect, useState, type RefObject } from "react";
import ReactQuill from "react-quill-new";
import { ImageUploadContext } from "./image-upload-context";
import {
  bindImageTransfers,
  type ImageTransfer,
} from "./quill-image-transfers";

export function UploadableQuill({
  editorRef,
  ...props
}: ReactQuill.ReactQuillProps & {
  editorRef: RefObject<ReactQuill | null>;
}) {
  const store = useContext(ImageUploadContext);
  const [jobs, setJobs] = useState<ImageTransfer[]>([]);
  useLayoutEffect(() => {
    const editor = editorRef.current?.getEditor();
    if (store && editor) return bindImageTransfers(editor, store, setJobs);
  }, [store, editorRef, props.bounds]);
  return (
    <>
      <ReactQuill {...props} ref={editorRef} />
      {jobs.map(({ id, retry, error, cancel }) => <TransferStatus key={id} retry={retry} error={error} cancel={cancel} />)}
    </>
  );
}

// Transfers are mutable; the React Compiler memoizes on props, so pass the fields, not the object.
type TransferStatusProps = Pick<ImageTransfer, "retry" | "error" | "cancel">;

function transferMessage({ retry, error }: Omit<TransferStatusProps, "cancel">) {
  if (!retry) return "Uploading image…";
  return error ? `Image upload failed: ${error}` : "Image upload failed.";
}

function TransferStatus({ retry, error, cancel }: Readonly<TransferStatusProps>) {
  return <output className="flex flex-wrap items-center gap-x-2 text-sm">
    <span>{transferMessage({ retry, error })}</span>
    {retry && <button className="underline" type="button" onClick={retry}>Retry</button>}
    <button className="underline" type="button" onClick={cancel}>Cancel</button>
  </output>;
}
