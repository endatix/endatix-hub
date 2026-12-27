"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import UserAvatar from "@/components/user/user-avatar";
import React, { useEffect, useRef } from "react";
import type { ChatMessage } from "@/lib/endatix-api/conversations/types";
import { useFormAssistant } from "../../use-cases/design-form";

const NO_MESSAGES: ChatMessage[] = [];

/** The designer's running conversation with the assistant. */
const ChatThread: React.FC = () => {
  const { chatContext } = useFormAssistant();
  return (
    <ChatMessages
      messages={chatContext?.messages ?? NO_MESSAGES}
      isResponsePending={chatContext?.isResponsePending}
    />
  );
};
export default ChatThread;

interface ChatMessagesProps {
  messages: ChatMessage[];
  isResponsePending?: boolean;
}

/** The messages of a conversation, also outside the designer. */
export function ChatMessages({
  messages: chatMessages,
  isResponsePending = false,
}: Readonly<ChatMessagesProps>) {
  const lastMessageRef = useRef<HTMLDivElement>(null);
  const isActiveConversationRef = useRef(false);

  useEffect(() => {
    const autoScrollTimeout = setTimeout(() => {
      if (
        !isActiveConversationRef.current &&
        chatMessages.length > 0 &&
        lastMessageRef.current
      ) {
        lastMessageRef.current.scrollIntoView({ behavior: "smooth" });
      }
    }, 500);

    return () => clearTimeout(autoScrollTimeout);
  }, [chatMessages]);

  useEffect(() => {
    if (isResponsePending && !isActiveConversationRef.current) {
      isActiveConversationRef.current = true;
    }
  }, [isResponsePending]);

  const scrollToLastMessage = () => {
    if (isActiveConversationRef.current && lastMessageRef.current) {
      lastMessageRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <ScrollArea className="relative h-full p-4">
      {chatMessages.map((message, index) => {
        const isLastMessage = index === chatMessages.length - 1;
        const shouldAddEffect =
          isActiveConversationRef.current && message.isAi && isLastMessage;

        return (
          <div
            key={message.id}
            className={`flex relative ${
              message.isAi ? "justify-start" : "justify-end"
            } mb-4`}
            ref={isLastMessage ? lastMessageRef : null}
          >
            <div
              className={`flex items-start gap-2 max-w-[90%] ${
                message.isAi ? "flex-row" : "flex-row-reverse"
              }`}
            >
              {message.isAi ? (
                <Avatar className="w-12 h-12 p-2 bg-muted">
                  <AvatarImage
                    className="h-10 p-1 pb-2.5 opacity-50"
                    src={"/assets/icons/atom.svg?height=16&width=16"}
                  />
                  <AvatarFallback>AI</AvatarFallback>
                </Avatar>
              ) : (
                <UserAvatar
                  className="w-10 h-10 bg-muted"
                  isLoggedIn={true}
                  displayName={"endatix"}
                />
              )}
              <div
                className={`flex p-3 rounded-lg ${
                  message.isAi ? "bg-secondary" : "bg-blue-100 dark:bg-blue-900"
                }`}
              >
                {message.isAi ? (
                  <TypingEffect
                    shouldAddEffect={shouldAddEffect}
                    content={message.content}
                    onNewWordTyped={() => scrollToLastMessage()}
                  />
                ) : (
                  <p className="line-height-sm">{message.content}</p>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </ScrollArea>
  );
}

interface TypingEffectProps {
  content: string;
  shouldAddEffect: boolean;
  onNewWordTyped?: () => void;
}
// TypingEffect component implementation
const TypingEffect: React.FC<TypingEffectProps> = ({
  content,
  onNewWordTyped,
  shouldAddEffect,
}) => {
  const [text, setText] = React.useState("");
  const [index, setIndex] = React.useState(0);

  const typingSpeed = React.useMemo(() => {
    if (!globalThis?.crypto) {
      return 30;
    }

    const array = new Uint32Array(1);
    globalThis.crypto.getRandomValues(array);
    return 10 + (array[0] % 30);
  }, []);

  React.useEffect(() => {
    if (!shouldAddEffect) {
      setText(content);
      return;
    }

    const interval = setInterval(() => {
      setText(content.slice(0, index + 1));
      setIndex(index + 1);
      if (onNewWordTyped) {
        onNewWordTyped();
      }
    }, typingSpeed);

    return () => clearInterval(interval);
  }, [content, index, onNewWordTyped, shouldAddEffect, typingSpeed]);

  return <p>{text}</p>;
};
