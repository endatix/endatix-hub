export function editorScope(actor: { tenantId: string; userId: string }, formId: string) {
  return JSON.stringify([actor.tenantId, actor.userId, formId]);
}
