import { api } from '@/lib/api';
import type { Item } from '@/features/items/types';

export interface Citation {
  itemId: string;
  title: string;
  quote: string;
}

export interface AnswerPart {
  text: string;
  citations: Citation[];
}

export interface ChatResponse {
  answer: AnswerPart[];
  sources: Item[];
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export const askLibrary = (question: string, history: ChatTurn[]) =>
  api<ChatResponse>('/chat', { method: 'POST', body: { question, history } });
