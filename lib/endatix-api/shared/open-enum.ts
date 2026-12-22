import { z } from "zod";

/** A string the API may add values to: the `Known` ones autocomplete, and any other is kept as sent. */
export function openEnum<Known extends string>(): z.ZodType<
  Known | (string & {})
> {
  return z.string();
}
