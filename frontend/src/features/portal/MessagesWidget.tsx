import { Maximize2, MessageSquare, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import type { Contact } from "@/api/types";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Spinner } from "@/components/ui/Spinner";
import { useApi } from "@/hooks/useApi";
import { ChatPanel, ContactButton, type Side, usePolling } from "./MessagesView";

interface MessagesWidgetProps {
  me: Side;
  page: string;
}

export function MessagesWidget({ me, page }: MessagesWidgetProps) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, error, reload } = useApi<Contact[]>("/messages/contacts");
  usePolling(reload);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (pathname.startsWith(page)) return null;

  const contacts = (data ?? []).filter((c) => me === "patient" || c.last_message || c.attended);
  const unread = contacts.reduce((sum, c) => sum + c.unread, 0);
  const selected = contacts.find((c) => c.id === selectedId) ?? null;

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="Messages"
          className="border-border bg-surface shadow-3 fixed right-4 bottom-24 z-50 flex h-[560px] max-h-[calc(100dvh-8rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border sm:right-6 sm:w-[400px]"
        >
          {selected ? (
            <ChatPanel
              key={selected.id}
              me={me}
              contact={selected}
              onChange={reload}
              onBack={() => setSelectedId(null)}
            />
          ) : (
            <>
              <div className="border-border flex items-center gap-3 border-b px-5 py-4">
                <span className="bg-primary text-on-primary flex size-10 items-center justify-center rounded-lg">
                  <MessageSquare className="size-5" aria-hidden />
                </span>
                <div className="flex-1">
                  <p className="text-body font-semibold">Messages</p>
                  <p className="text-caption text-muted">
                    {unread ? `${unread} unread` : "You're all caught up"}
                  </p>
                </div>
                <Link
                  to={page}
                  onClick={() => setOpen(false)}
                  aria-label="Open messages page"
                  className="text-subtle hover:bg-surface-muted hover:text-text inline-flex size-9 items-center justify-center rounded-md"
                >
                  <Maximize2 className="size-4" aria-hidden />
                </Link>
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                {error ? (
                  <div className="p-5">
                    <ErrorMessage error={error} onRetry={reload} />
                  </div>
                ) : !data ? (
                  <Spinner />
                ) : contacts.length === 0 ? (
                  <EmptyState
                    icon={MessageSquare}
                    title="No conversations yet"
                    body={
                      me === "patient"
                        ? "Book a doctor to start chatting with them."
                        : "Patients appear here after their consultation is completed."
                    }
                  />
                ) : (
                  <ul aria-label="Conversations" className="flex-1 overflow-y-auto">
                    {contacts.map((c) => (
                      <li key={c.id}>
                        <ContactButton
                          me={me}
                          contact={c}
                          active={false}
                          onClick={() => setSelectedId(c.id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? "Close messages" : "Open messages"}
        className="bg-primary text-on-primary shadow-2 hover:bg-primary-hover fixed right-4 bottom-6 z-50 flex size-14 items-center justify-center rounded-full sm:right-6"
      >
        {open ? (
          <X className="size-6" aria-hidden />
        ) : (
          <MessageSquare className="size-6" aria-hidden />
        )}
        {!open && unread > 0 && (
          <span
            aria-label={`${unread} unread messages`}
            className="bg-danger text-on-danger text-caption border-surface absolute -top-1 -right-1 flex h-6 min-w-6 items-center justify-center rounded-full border-2 px-1.5 font-semibold"
          >
            {unread}
          </span>
        )}
      </button>
    </>
  );
}
