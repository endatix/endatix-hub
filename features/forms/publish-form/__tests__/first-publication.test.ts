import { expect, it, vi } from "vitest";
import { Result } from "@/lib/result";
import type { FormPublication } from "@/lib/endatix-api/forms/types";
import { startFirstPublication, readFirstPublication } from "../first-publication";
import { startPublication, readPublication, readHead } from "../publication.action";

vi.mock("../publication.action", () => ({
  startPublication: vi.fn(), readPublication: vi.fn(), readHead: vi.fn(),
}));

const id = "1576475895999234048";
const observation = { version: "9007199254740993", scope: JSON.stringify(["2", "3", id]) };
const created = { id, observation };
const operation: FormPublication = {
  formId: id, id: "1576475897408520192", draftVersion: observation.version,
  requestedAt: "2026-11-29T07:50:00Z", status: "queued",
};

it("starts once at the decimal version observed on creation and follows its receipt", async () => {
  // Arrange
  vi.mocked(startPublication).mockResolvedValue({ result: Result.success(operation), stale: undefined });
  vi.mocked(readPublication).mockResolvedValue(Result.success({
    ...operation, status: "completed", outcome: "published", definitionNumber: 1, definitionId: "1576475906187198464",
  }));
  // Act
  const started = await startFirstPublication(created);
  const completed = await readFirstPublication(created, operation.id);
  // Assert
  expect(startPublication).toHaveBeenCalledExactlyOnceWith(id, observation, {
    partials: { policy: "keep_all" }, acknowledgedFindings: [],
  });
  expect(started).toMatchObject({ kind: "watch", operationId: operation.id });
  expect(completed).toMatchObject({ kind: "live" });
  expect(readHead).not.toHaveBeenCalled();
});

it.each([
  [403, "Permission denied.", "Permission denied"],
  [404, "Not found.", "unavailable"],
  [412, "Stale draft.", "draft changed"],
] as const)("retains the created form after %i without obtaining a new precondition", async (statusCode, message, reason) => {
  // Arrange
  vi.mocked(startPublication).mockResolvedValue({ result: Result.error(message, undefined, undefined, { statusCode }), stale: undefined });
  // Act & Assert
  expect(await startFirstPublication(created)).toMatchObject({ kind: "retained", message: expect.stringContaining(reason) });
  expect(startPublication).toHaveBeenCalledTimes(1);
  expect(readHead).not.toHaveBeenCalled();
});

it("reads the live state after a lost admission response without restarting", async () => {
  // Arrange
  vi.mocked(startPublication).mockRejectedValue(new Error("lost reply"));
  vi.mocked(readHead).mockResolvedValue(Result.success({version:"2",activeNumber:1,jsonData:"{}",recordsSinceSnapshot:0,hasUnpublishedChanges:true,contentHash:"updated"}));
  // Act & Assert
  expect(await startFirstPublication(created)).toMatchObject({kind:"uncertain",message:expect.stringContaining("current published version is v1")});
  expect(startPublication).toHaveBeenCalledTimes(1);
  expect(readHead).toHaveBeenCalledExactlyOnceWith(id, observation.scope);
});

it.each([{ mode: "check", status: "checked" }, { draftVersion: "2" }, { formId: "27" }, { id: "513" }])(
  "never credits another operation or a checked preview (%j)", async other => {
    // Arrange: the wire can violate the publish-only DTO.
    vi.mocked(readPublication).mockResolvedValue(Result.success({...operation, ...other} as FormPublication));
    vi.mocked(readHead).mockResolvedValue(Result.error("Unavailable"));
    // Act & Assert
    expect(await readFirstPublication(created, operation.id)).toMatchObject({kind:"uncertain"});
    expect(startPublication).not.toHaveBeenCalled();
  },
);

it.each([
  {status:"refused",findings:{draftVersion:observation.version,findings:[{blocking:true,message:"Duplicate column"}]}},
  {status:"refused",failureReason:"Blocked"},
  {status:"failed",failureReason:"Commit failed"},
])("retains a definitively unsuccessful first operation (%j)",async change=>{
  vi.mocked(readPublication).mockResolvedValueOnce(Result.success({...operation,...change} as FormPublication));
  expect(await readFirstPublication(created,operation.id)).toMatchObject({kind:"retained"});
  expect(startPublication).not.toHaveBeenCalled();
});

it.each(["completed","failed"] as const)("recognizes an unchanged commit without announcing a new version (%s)",async status=>{
  vi.mocked(readPublication).mockResolvedValueOnce(Result.success({...operation,status,outcome:"unchanged",definitionNumber:3,definitionId:"42"}));
  expect(await readFirstPublication(created,operation.id)).toMatchObject({kind:"live",message:expect.stringContaining("No new version was created")});
});

it.each([{outcome:null},{definitionId:null},{definitionNumber:0}])("reconciles an incomplete first receipt %j instead of announcing it",async invalid=>{
  vi.mocked(readPublication).mockResolvedValueOnce(Result.success({...operation,status:"completed",outcome:"published",definitionId:"42",definitionNumber:2,...invalid}));
  vi.mocked(readHead).mockResolvedValueOnce(Result.error("Cannot confirm"));
  expect(await readFirstPublication(created,operation.id)).toMatchObject({kind:"uncertain"});
  expect(startPublication).not.toHaveBeenCalled();
});
