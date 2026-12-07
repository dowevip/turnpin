export type ChatGPTStarredMessageRole = 'user' | 'assistant';

export type ChatGPTStarredMessage = {
  id: string;
  conversationId: string;
  conversationTitle: string;
  url: string;
  turnId?: string;
  messageId?: string;
  messageAnchor: string;
  role: ChatGPTStarredMessageRole;
  snippet: string;
  fingerprint?: string;
  createdAt: number;
  updatedAt: number;
};

export type ChatGPTStarredMessageInput = {
  conversationId: string;
  conversationTitle: string;
  url: string;
  turnId?: string;
  messageId?: string;
  messageAnchor: string;
  role: ChatGPTStarredMessageRole;
  snippet: string;
  fingerprint?: string;
};

export type ChatGPTPendingLocateTarget = {
  conversationId: string;
  url: string;
  role: ChatGPTStarredMessageRole;
  turnId?: string;
  messageId?: string;
  messageAnchor: string;
  snippet?: string;
  fingerprint?: string;
  expiresAt: number;
};
