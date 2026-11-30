/** A token selects the submission on the server. An opened ID only guards against a changed cookie. */
export type SubmissionTarget = string | {urlToken?: string; openedSubmissionId: string; partitionedCookie?:boolean};

export function openedTarget(urlToken?: string, openedSubmissionId?: string, partitionedCookie?:boolean): SubmissionTarget | undefined {
  return openedSubmissionId ? {urlToken, openedSubmissionId, partitionedCookie} : urlToken;
}
