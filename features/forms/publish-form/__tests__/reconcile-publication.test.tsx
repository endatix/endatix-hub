import {act,fireEvent,render,screen} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {Result} from "@/lib/result";
import {readHead} from "../publication.action";
import {ReconcilePublication} from "../ui/reconcile-publication";
vi.mock("../publication.action",()=>({readHead:vi.fn()}));

it.each([null,3])("unlocks designer only after the scoped read and durable reconciliation (live %s)",async activeNumber=>{
  // Arrange
  const head={version:"2",jsonData:"{}",contentHash:"hash",hasUnpublishedChanges:true,recordsSinceSnapshot:0,activeNumber};
  const persisted=Promise.withResolvers<void>();
  const controller={refreshPublishedHead:vi.fn().mockRejectedValueOnce(new Error("Storage unavailable")).mockReturnValueOnce(persisted.promise)};
  vi.mocked(readHead).mockResolvedValueOnce(Result.error("Permission denied")).mockResolvedValue(Result.success(head));
  const done=vi.fn();
  render(<ReconcilePublication draft={{formId:"16",scope:"publisher",controller}} done={done}/>);
  const check=screen.getByRole("button",{name:"Check current draft"});
  // Act & Assert
  fireEvent.click(check);await screen.findByText("Permission denied");
  expect(screen.queryByRole("button",{name:"Return to designer"})).toBeNull();
  fireEvent.click(check);await screen.findByText("Could not confirm the saved draft. Check again.");
  fireEvent.click(check);fireEvent.click(check);
  await act(async()=>persisted.resolve());
  expect(vi.mocked(readHead).mock.calls).toEqual(Array(3).fill(["16","publisher"]));
  expect(controller.refreshPublishedHead).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status").textContent).toContain(activeNumber?"v3":"no live version");
  expect(done).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Return to designer"}));
  expect(done).toHaveBeenCalledOnce();
});
