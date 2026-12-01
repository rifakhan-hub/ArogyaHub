import { api } from "./client";
import type { ChatMessage } from "./types";

export async function sendMessage(contactId: string, body: string) {
  const res = await api.post<ChatMessage>(`/messages/${contactId}`, { body });
  return res.data;
}
