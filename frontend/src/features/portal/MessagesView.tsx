import { ArrowLeft, MessageSquare, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { sendMessage } from "@/api/messages";
import type { ChatMessage, Contact } from "@/api/types";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Textarea } from "@/components/ui/Input";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { formatDay, formatRelativeDay, formatTime, todayIST } from "@/lib/dates";

const REFRESH_MS = 5000;

export type Side = "patient" | "doctor";

export function usePolling(reload: () => void) {
  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);
}

function shortTime(date: string) {
  return todayIST(new Date(date)) === todayIST() ? formatTime(date) : formatRelativeDay(date);
}

interface MessagesViewProps {
  me: Side;
  contacts: Contact[];
  selected: Contact | null;
  onSelect: (id: string) => void;
  onChange: () => void;
  emptyTitle: string;
  emptyBody: string;
}

export function MessagesView({
  me,
  contacts,
  selected,
  onSelect,
  onChange,
  emptyTitle,
  emptyBody,
}: MessagesViewProps) {
  return (
    <Card className="grid h-[620px] overflow-hidden md:grid-cols-[320px_1fr]">
      <div className="border-border flex min-h-0 flex-col border-b md:border-r md:border-b-0">
        {contacts.length === 0 ? (
          <EmptyState icon={MessageSquare} title={emptyTitle} body={emptyBody} />
        ) : (
          <ul aria-label="Conversations" className="flex-1 overflow-y-auto">
            {contacts.map((c) => (
              <li key={c.id}>
                <ContactButton
                  me={me}
                  contact={c}
                  active={c.id === selected?.id}
                  onClick={() => onSelect(c.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected ? (
        <ChatPanel key={selected.id} me={me} contact={selected} onChange={onChange} />
      ) : (
        <div className="hidden items-center justify-center md:flex">
          <EmptyState
            icon={MessageSquare}
            title="Pick a conversation"
            body="Choose someone from the list to read and send messages."
          />
        </div>
      )}
    </Card>
  );
}

export function ContactButton({
  me,
  contact,
  active,
  onClick,
}: {
  me: Side;
  contact: Contact;
  active: boolean;
  onClick: () => void;
}) {
  const detail = me === "patient" ? contact.detail : `Last visit ${formatDay(contact.last_visit)}`;
  const preview = contact.last_message
    ? `${contact.last_sender === me ? "You: " : ""}${contact.last_message}`
    : "No messages yet";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={cn(
        "border-border flex w-full items-start gap-3 border-b px-4 py-3 text-left transition-colors",
        active ? "bg-primary-soft" : "hover:bg-surface-muted",
      )}
    >
      <Avatar name={contact.name} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-body truncate font-semibold">{contact.name}</span>
          {contact.last_at && (
            <span className="text-caption text-subtle shrink-0">{shortTime(contact.last_at)}</span>
          )}
        </span>
        {detail && <span className="text-caption text-muted block truncate">{detail}</span>}
        <span className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "text-small block truncate",
              contact.unread ? "text-text font-medium" : "text-muted",
            )}
          >
            {preview}
          </span>
          {contact.unread > 0 && (
            <span
              aria-label={`${contact.unread} unread`}
              className="bg-primary text-on-primary text-caption flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 font-semibold"
            >
              {contact.unread}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export function ChatPanel({
  me,
  contact,
  onChange,
  onBack,
}: {
  me: Side;
  contact: Contact;
  onChange: () => void;
  onBack?: () => void;
}) {
  const { data: messages, error, reload } = useApi<ChatMessage[]>(`/messages/${contact.id}`);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const count = messages?.length ?? 0;
  usePolling(reload);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    if (count) onChange();
  }, [count, onChange]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await sendMessage(contact.id, body);
      setText("");
      reload();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label={`Chat with ${contact.name}`} className="flex min-h-0 flex-col">
      <header className="border-border flex items-center gap-3 border-b px-5 py-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to conversations"
            className="text-subtle hover:bg-surface-muted hover:text-text -ml-2 inline-flex size-8 items-center justify-center rounded-md"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </button>
        )}
        <Avatar name={contact.name} />
        <div className="min-w-0">
          <h2 className="text-body truncate font-semibold">{contact.name}</h2>
          {contact.detail && <p className="text-caption text-muted truncate">{contact.detail}</p>}
        </div>
      </header>

      {error ? (
        <div className="flex-1 p-6">
          <ErrorMessage error={error} onRetry={reload} />
        </div>
      ) : (
        <ol
          ref={listRef}
          aria-label="Messages"
          className="bg-surface-muted/40 flex-1 overflow-y-auto p-5"
        >
          {messages && messages.length === 0 && (
            <li className="text-small text-muted py-10 text-center">No messages yet. Say hello.</li>
          )}
          {messages?.map((m, i) => {
            const mine = m.sender === me;
            const day = todayIST(new Date(m.created_at));
            const newDay = i === 0 || todayIST(new Date(messages[i - 1].created_at)) !== day;
            return (
              <li key={m.id} className="flex flex-col">
                {newDay && (
                  <span className="text-caption text-subtle my-3 self-center">
                    {formatRelativeDay(m.created_at)}
                  </span>
                )}
                <div
                  className={cn(
                    "mb-2 max-w-[75%] rounded-2xl px-4 py-2",
                    mine
                      ? "bg-primary text-on-primary self-end rounded-br-sm"
                      : "bg-surface border-border self-start rounded-bl-sm border",
                  )}
                >
                  <p className="text-body break-words whitespace-pre-wrap">{m.body}</p>
                  <p
                    className={cn("text-caption mt-1", mine ? "text-on-primary/80" : "text-subtle")}
                  >
                    {formatTime(m.created_at)}
                    {mine && m.read ? " · Seen" : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <form onSubmit={send} className="border-border flex items-end gap-3 border-t p-4">
        <Textarea
          aria-label="Message"
          rows={2}
          maxLength={2000}
          placeholder={`Message ${contact.name}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          className="flex-1 resize-none"
        />
        <Button type="submit" loading={sending} disabled={!text.trim()}>
          <Send aria-hidden /> Send
        </Button>
      </form>
    </section>
  );
}
