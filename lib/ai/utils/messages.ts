// Message-content helpers.
//
// LangChain's `BaseMessage.content` is `string | MessageContentComplex[]`
// (Anthropic returns the array form with `text`, `tool_use`, etc. blocks).
// Graph nodes that need the plain-text payload of a message shouldn't
// re-implement the narrowing inline — it's noisy and easy to get wrong.

import type { BaseMessage } from "@langchain/core/messages";

/**
 * Plain-text content of a message. Handles both the string form and
 * Anthropic's content-block-array form. Non-text blocks (tool_use,
 * tool_result, image) contribute nothing to the returned string.
 */
export function messageText(message: BaseMessage | undefined): string {
  if (!message) return "";
  const content = message.content;
  if (typeof content === "string") return content;
  return content
    .map((block) => ("text" in block ? block.text : ""))
    .join("\n");
}

/** Plain text of the most recent message in the list, or "". */
export function lastMessageText(messages: readonly BaseMessage[]): string {
  return messageText(messages.at(-1));
}
