/** What `answer` settles as, or `late` when that takes longer than `ms`. The work itself is not stopped. */
export function inTime<T>(answer: Promise<T>, ms: number, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late), ms);
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}
