import type { Form } from "@/types";

/**
 * Whether nobody has published the form yet. The API lets no one respond until then, also when the
 * form is on. An older API sends no `publishedAt` and has no such rule, so its forms count as published.
 */
export const isNeverPublished = (form: Pick<Form, "publishedAt">): boolean =>
  form.publishedAt === null;
