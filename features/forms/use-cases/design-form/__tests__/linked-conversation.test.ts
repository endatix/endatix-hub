import { expect, it } from "vitest";
import { emptyConversationState } from "../form.assistant.domain";
import { conversationStateReducer, ConversationActionType } from "../form-assistant.reducer";

it("keeps the AI thread and the created form as independent identities", () => {
  // Arrange
  const conversation = { ...emptyConversationState(), agentId:"51", threadId:"52" };
  // Act
  const linked = conversationStateReducer(conversation, {
    type: ConversationActionType.SET_FORM_ID, payload: { formId:"1576477699747086336" },
  });
  // Assert
  expect(linked).toMatchObject({agentId:"51", threadId:"52", formId:"1576477699747086336"});
});
