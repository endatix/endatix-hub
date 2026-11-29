import { useRef, useState } from "react";

/** Replace the retained review only after the current draft passes preparation. */
export function useReviewReturn(prepare:(note:string)=>Promise<string | undefined>, ready:()=>void) {
  const [problem,setProblem] = useState<{note:string;message:string}>();
  const pending = useRef(false);
  async function resumeReview(note:string) {
    if (pending.current) return;
    pending.current = true;
    try {
      const message = await prepare(note);
      if (message) return setProblem({note,message});
      setProblem(undefined);
      ready();
    } catch {
      setProblem({note,message:"Could not check the draft. Try again."});
    } finally {pending.current=false;}
  }
  return {problem,resumeReview,dismissProblem:()=>setProblem(undefined)};
}
