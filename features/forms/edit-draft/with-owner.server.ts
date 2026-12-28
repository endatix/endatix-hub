import "server-only";

import type { NextRequest } from "next/server";
import { apiResponses } from "@/lib/utils/route-handlers";
import type { DesignerOwner } from "./designer-access.server";
import { ownerFrom, RELOAD_PAGE } from "./owner-headers";

type RouteParams = { params: Promise<{ formId: string }> };

/** A web route of an open designer, answered for the account that opened it. */
export const withOwner =
  (answer: (request: NextRequest, owner: DesignerOwner) => Promise<Response>) =>
  async (request: NextRequest, { params }: RouteParams): Promise<Response> => {
    const { formId } = await params;
    const owner = ownerFrom(request.headers, formId);
    return owner
      ? answer(request, owner)
      : apiResponses.badRequest({ detail: RELOAD_PAGE });
  };
