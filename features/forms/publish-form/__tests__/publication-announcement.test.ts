import {expect,it,vi} from "vitest";
import {Result} from "@/lib/result";
import {publicationAnnouncement} from "../publication-receipt";
import {readLiveDefinition} from "../publication.action";
import {completed} from "./publication-fixture";
vi.mock("../publication.action",()=>({readLiveDefinition:vi.fn()}));

it.each([
  [{id:"123",number:2},"v2 is live"],
  [{id:"124",number:2},"Published v2"],
  [{id:"123",number:3},"Published v2"],
] as const)("compares the live definition and number with the receipt (%j)",async(live,label)=>{
  vi.mocked(readLiveDefinition).mockResolvedValueOnce(Result.success(live));
  expect(await publicationAnnouncement(completed,"editor-scope",2)).toBe(label);
});

it("reports the operation's own outcome if the refreshed head has moved or its identity cannot be read",async()=>{
  expect(await publicationAnnouncement(completed,"editor-scope",3)).toBe("Published v2");
  expect(await publicationAnnouncement({...completed,outcome:"unchanged"},"editor-scope",3)).toBe("No new version · draft matched v2");
  expect(readLiveDefinition).not.toHaveBeenCalled();
  vi.mocked(readLiveDefinition).mockRejectedValueOnce(new Error("Unavailable"));
  expect(await publicationAnnouncement(completed,"editor-scope",2)).toBe("Published v2");
});
