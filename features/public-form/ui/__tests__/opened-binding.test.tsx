import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useOpenedBinding } from "../use-opened-binding";
import { useRecordOpen } from "../../application/submission-queue";
import { reloadPage } from "@/lib/utils/reload-page";
import type { Submission } from "@/lib/endatix-api";

vi.mock("../../application/submission-queue", () => ({ useRecordOpen:vi.fn() }));
vi.mock("@/lib/utils/reload-page", () => ({reloadPage:vi.fn()}));

const partial:Submission = {id:"42", formId:"9",formDefinitionId:"11",createdAt:new Date(),
  isComplete:false,status:"draft",token:"",jsonData:'{"answer":"mine"}',metadata:'{"variables":{"city":"A"}}',currentPage:0};
const resumed = {submissionId:"42",formDefinitionId:"11",resumed:true,savedPage:0,
  savedAnswers:partial.jsonData,savedMetadata:partial.metadata};

it.each([
  {initial:undefined, opened:resumed},
  {initial:partial, opened:{...resumed,savedMetadata:'{"variables":{"city":"B"}}'}},
  {initial:partial, opened:{...resumed,formDefinitionId:"12"}},
])("reloads from the binding without accepting an outdated page", ({initial,opened}) => {
  const accept = vi.fn();
  const {result} = renderHook(() => useOpenedBinding({formId:"9",definitionId:"11",submission:initial,urlToken:undefined,isReady:true},accept));
  expect(result.current).toBe("opening");
  act(() => vi.mocked(useRecordOpen).mock.lastCall![0].onOpened(opened));
  expect(accept).not.toHaveBeenCalled();
  expect(reloadPage).toHaveBeenCalledOnce();
  expect(result.current).toBe("opening");
});

it("accepts the matching response and its authoritative submission ID", () => {
  const accept = vi.fn();
  const {result} = renderHook(() => useOpenedBinding({formId:"9",definitionId:"11",submission:partial,urlToken:undefined,isReady:true},accept));
  act(() => vi.mocked(useRecordOpen).mock.lastCall![0].onOpened(resumed));
  expect(result.current).toBe("bound");
  expect(accept).toHaveBeenCalledWith("42");
});
