import {beforeEach,expect,it,vi} from "vitest";
import {Result} from "@/lib/result";
import {toast} from "@/components/ui/toast";
import {openCreatedForm} from "../client";
import {readFirstPublication} from "../first-publication";
import {readHead,readPublication,startPublication} from "../publication.action";

vi.mock("../publication.action",()=>({readHead:vi.fn(),readPublication:vi.fn(),startPublication:vi.fn()}));
vi.mock("@/components/ui/toast",()=>({toast:{warning:vi.fn(),info:vi.fn(),success:vi.fn()}}));
const router={push:vi.fn(),replace:vi.fn(),back:vi.fn(),forward:vi.fn(),refresh:vi.fn(),prefetch:vi.fn(),bfcacheId:"created"};
const form={id:"16",observation:{version:"1",scope:"editor"},review:false};
const receipt={id:"42",formId:"16",draftVersion:"1",status:"published" as const,requestedAt:"today",
  outcome:"published" as const,definitionId:"60",definitionNumber:1};

beforeEach(()=>sessionStorage.clear());

it("pins admission through creation navigation and reconciles a different commit without replacing the form",async()=>{
  vi.mocked(startPublication).mockResolvedValueOnce({stale:undefined,result:Result.success(receipt)});
  vi.mocked(readPublication).mockResolvedValueOnce(Result.success({...receipt,status:"completed",definitionId:"61"}));
  vi.mocked(readHead).mockResolvedValueOnce(Result.error("Unavailable"));
  await openCreatedForm(form,router);
  const destination=new URL(router.push.mock.lastCall![0],"https://hub.example.test");
  expect(destination.pathname).toBe("/forms/16/design");
  expect(destination.searchParams.get("createdVersion")).toBe("1");
  expect(await readFirstPublication(form,destination.searchParams.get("publication")!)).toMatchObject({kind:"uncertain"});
  expect(readHead).toHaveBeenCalledExactlyOnceWith("16","editor");
  expect(startPublication).toHaveBeenCalledOnce();expect(router.push).toHaveBeenCalledOnce();
});

it("leaves an unlinked conversation open and offers its created form without publication",async()=>{
  await openCreatedForm({id:"16",unlinkedThread:"conversation"},router);
  expect(router.push).not.toHaveBeenCalled();
  expect(toast.warning).toHaveBeenCalledWith(expect.objectContaining({description:expect.stringContaining("conversation")}));
  expect(startPublication).not.toHaveBeenCalled();
});
