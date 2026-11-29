import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {DraftAutosave} from "@/lib/survey-features/draft-autosave/controller";
import {Result} from "@/lib/result";
import {DraftResolution} from "../draft-resolution";
import {readConflictHead} from "../read-conflict-head.action";

vi.mock("../read-conflict-head.action",()=>({readConflictHead:vi.fn()}));
const base={version:"1",jsonData:"{}",contentHash:"old",activeNumber:1,hasUnpublishedChanges:false,recordsSinceSnapshot:0};
const peer={...base,version:"2",jsonData:'{"title":"Peer"}',contentHash:"new"};
function conflict(rawText?:string) {
  const load=vi.fn();
  const controller=new DraftAutosave({...DraftAutosave.empty(base),rawText},{sessionId:"tab",
    change:vi.fn(),load,persist:vi.fn().mockResolvedValue(undefined),send:vi.fn(),online:()=>true});
  controller.publicationConflict(peer);
  const props={controller,view:{head:peer,status:"conflict" as const,count:0},formId:"12",scope:"scope",recheck:false,dismiss:vi.fn()};
  render(<DraftResolution {...props}/>);
  return {load,controller};
}

it("offers only the latest draft when a stale publication has no device edits",async()=>{
  // Arrange
  const {load}=conflict();
  vi.mocked(readConflictHead).mockResolvedValueOnce(Result.error("Try again")).mockResolvedValueOnce(Result.success(peer));
  const latest=screen.getByRole("button",{name:"Load latest draft"});
  expect(screen.queryByRole("button",{name:"Keep mine"})).toBeNull();
  expect(screen.queryByText(/over the version/)).toBeNull();
  // Act & Assert
  fireEvent.click(latest);await screen.findByRole("alert");
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(latest);
  await waitFor(()=>expect(load).toHaveBeenCalledWith(peer.jsonData));
});

it("keeps the recovery choices for unsubmitted JSON text even with no queued journal edits",()=>{
  // Arrange & Act
  conflict("{");
  // Assert
  expect(screen.getByRole("button",{name:"Keep mine"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Download local copy"})).toBeTruthy();
  expect(screen.getByText(/over the version/)).toBeTruthy();
});
