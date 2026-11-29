import {act,renderHook} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {useReviewReturn} from "../use-review-return";

it("keeps the parked note until one fresh review succeeds, including a failed retry", async()=>{
  // Arrange
  const pending = Promise.withResolvers<string | undefined>();
  const prepare = vi.fn<(note:string)=>Promise<string | undefined>>()
    .mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error("Disconnected")).mockResolvedValueOnce(undefined);
  const replace = vi.fn();
  const {result} = renderHook(()=>useReviewReturn(prepare,replace));
  const note = "Keep the expense explanation";
  // Act: an overlapping activation does not start another attempt or consume the old review.
  let opening:Promise<void>;
  act(()=>{opening=result.current.resumeReview(note);void result.current.resumeReview(note);});
  await act(async()=>{pending.resolve("Draft changed during checks");await opening;});
  // Assert
  expect(prepare).toHaveBeenCalledOnce();
  expect(result.current.problem).toEqual({message:"Draft changed during checks",note});
  await act(()=>result.current.resumeReview(note));
  expect(result.current.problem?.note).toBe(note);
  expect(replace).not.toHaveBeenCalled();
  await act(()=>result.current.resumeReview(note));
  expect(replace).toHaveBeenCalledOnce();
  expect(result.current.problem).toBeUndefined();
});
