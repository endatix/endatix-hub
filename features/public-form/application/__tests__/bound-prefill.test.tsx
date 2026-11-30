import {act, renderHook} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {Model} from "survey-core";
import {useBoundPrefill} from "../use-search-params-variables.hook";
const {enqueue} = vi.hoisted(() => ({enqueue:vi.fn()}));
vi.mock("next/navigation",()=>({useSearchParams:()=>new URLSearchParams("city=untrusted&seat=12"),useRouter:()=>({})}));
vi.mock("../submission-queue",()=>({useSubmissionQueue:()=>({enqueueSubmission:enqueue})}));

it("writes URL prefill only after binding and preserves frozen participant values", () => {
  const model = new Model({});
  model.setVariable("city","Frozen city");
  const {rerender} = renderHook(({bound}) => useBoundPrefill(bound?model:null,"9",{openedSubmissionId:bound?"12":undefined,frozenVariables:{City:"Frozen city"}}),{initialProps:{bound:false}});
  expect(enqueue).not.toHaveBeenCalled();
  act(() => rerender({bound:true}));
  expect(model.getVariable("city")).toBe("Frozen city");
  expect(model.getVariable("seat")).toBe("12");
  expect(JSON.parse(enqueue.mock.lastCall![0].metadata).variables).toMatchObject({city:"Frozen city",seat:"12"});
});
