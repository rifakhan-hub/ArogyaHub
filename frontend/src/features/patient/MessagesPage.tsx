import { useSearchParams } from "react-router";
import type { Contact } from "@/api/types";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { MessagesView, usePolling } from "@/features/portal/MessagesView";
import { useApi } from "@/hooks/useApi";

export default function MessagesPage() {
  const [params, setParams] = useSearchParams();
  const { data: contacts, error, reload } = useApi<Contact[]>("/messages/contacts");
  usePolling(reload);

  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!contacts) return <Spinner />;

  const selected = contacts.find((c) => c.id === params.get("with")) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <title>Messages · Patient portal</title>
      <PageHeader
        title="Messages"
        description="Chat with the doctors you have booked. Doctors usually reply within a day."
      />
      <MessagesView
        me="patient"
        contacts={contacts}
        selected={selected}
        onSelect={(id) => setParams({ with: id })}
        onChange={reload}
        emptyTitle="No conversations yet"
        emptyBody="Book a doctor to start chatting with them."
      />
    </div>
  );
}
