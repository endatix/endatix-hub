import {renderHook} from "@testing-library/react";
import {expect, it, vi} from "vitest";
import {SurveyCreatorModel} from "survey-creator-core";
import type {FormCheckFinding} from "@/lib/endatix-api/forms/types";
import {useQuestionLink} from "../finding-question";

it("only offers a jump to a question still in the reviewed document", () => {
  // Arrange
  const creator = new SurveyCreatorModel();
  creator.JSON = {pages:[{name:"expenses",elements:[{type:"text",name:"Id"}]}]};
  const controller = {localDocument:JSON.stringify(creator.JSON)};
  const {result} = renderHook(() => useQuestionLink({creator,controller}));
  const finding:FormCheckFinding = {key:"collision",code:"export/name-collision",message:"Duplicate column",
    origin:"server",severity:"warning",blocking:false,requiresAck:true,path:{element:"/pages/name:expenses/elements/name:Id"}};
  // Act & Assert
  const jump = result.current(finding);
  expect(jump).toBeTypeOf("function");
  expect(result.current({...finding,path:{element:"/pages/name:other/elements/name:Id"}})).toBeUndefined();
  expect(result.current({...finding,path:{element:"expenses"}})).toBeUndefined();
  expect(result.current({...finding,path:{}})).toBeUndefined();
  const select = vi.spyOn(creator,"selectElement");
  controller.localDocument = "{}";
  jump?.();
  expect(select).not.toHaveBeenCalled();
  creator.dispose();
});
