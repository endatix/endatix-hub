import { z } from "zod";
import {
  createEndatixIdSchema,
  isFormVersion,
} from "@/lib/utils/type-validators";

export const reviewRouteSchema = z.object({
  formId: createEndatixIdSchema("formId").refine((id) => !id.startsWith("0")),
  reviewId: z.uuid().refine((id) => id === id.toLowerCase()),
});

const version = z.string().regex(/^(0|[1-9]\d*)$/).refine(isFormVersion);
const common = reviewRouteSchema.extend({ baseVersion: version });
const finding = z.object({
  ruleId: z.string(),
  severity: z.enum(["error", "warning", "info"]),
  message: z.string(),
  pointer: z.string(),
});

// RFC 6901: the root is "", otherwise slash-delimited tokens escape ~ and /.
const pointer = z.string().refine((path) =>
  path === "" || (path.startsWith("/") && !/~(?![01])/.test(path)),
);
const operations = z.array(z.discriminatedUnion("op", [
  z.object({ op: z.enum(["add", "replace", "test"]), path: pointer, value: z.unknown().nonoptional() }),
  z.object({ op: z.enum(["copy", "move"]), path: pointer, from: pointer }),
  z.object({ op: z.literal("remove"), path: pointer }),
])).nonempty();

function isOperationList(text: string) {
  try {
    // Validate shape only. Never reserialize the values for display or infer a candidate.
    return operations.safeParse(JSON.parse(text)).success;
  } catch {
    return false;
  }
}

export const reviewSchema = z.discriminatedUnion("status", [
  common.extend({
    status: z.literal("pending"),
    formName: z.string(),
    expiresAt: z.iso.datetime(),
    operationsJson: z.string().refine(isOperationList),
    findings: z.array(finding),
    binding: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  }),
  common.extend({ status: z.enum(["stale", "expired"]) }),
  common.extend({
    status: z.enum(["saved", "unchanged"]),
    version,
    contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  }),
]);

export type Review = z.infer<typeof reviewSchema>;
export type ReviewRoute = z.infer<typeof reviewRouteSchema>;

export function reviewForRoute(value: unknown, route: ReviewRoute): Review | null {
  const review = reviewSchema.safeParse(value);
  if (!review.success) return null;
  const data = review.data;
  if (data.formId !== route.formId || data.reviewId !== route.reviewId) return null;
  if (data.status === "saved" && BigInt(data.version) <= BigInt(data.baseVersion)) return null;
  if (data.status === "unchanged" && data.version !== data.baseVersion) return null;
  if (data.status === "pending" && Date.parse(data.expiresAt) <= Date.now()) {
    return { ...route, baseVersion: data.baseVersion, status: "expired" };
  }
  return data;
}
