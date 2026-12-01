import { useSearchParams } from "react-router";
import type { Contact } from "@/api/types";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { Tabs } from "@/components/ui/Tabs";
import { MessagesView, usePolling } from "@/features/portal/MessagesView";
import { useApi } from "@/hooks/useApi";

export default function DoctorMessagesPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "chats";
  const { data: contacts, error, reload } = useApi<Contact[]>("/messages/contacts");
  usePolling(reload);

  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!contacts) return <Spinner />;

  const chats = contacts.filter((c) => c.last_message);
  const attended = contacts.filter((c) => c.attended);
  const shown = tab === "attended" ? attended : chats;
  const selected = contacts.find((c) => c.id === params.get("with")) ?? null;

  function open(next: Record<string, string>) {
    setParams({ tab, ...(selected ? { with: selected.id } : {}), ...next });
  }

  return (
    <div className="flex flex-col gap-6">
      <title>Messages · Doctor portal</title>
      <PageHeader
        title="Messages"
        description="Chat with your patients, or start a conversation with someone you have seen."
      />
      <Tabs
        label="Message sections"
        tabs={[
          { value: "chats", label: "Chats", count: chats.filter((c) => c.unread > 0).length },
          { value: "attended", label: "Attended", count: attended.length },
        ]}
        value={tab}
        onChange={(value) => open({ tab: value })}
      />
      <MessagesView
        me="doctor"
        contacts={shown}
        selected={selected}
        onSelect={(id) => open({ with: id })}
        onChange={reload}
        emptyTitle={tab === "attended" ? "No attended patients yet" : "No chats yet"}
        emptyBody={
          tab === "attended"
            ? "Patients appear here after their consultation is completed."
            : "Open the Attended tab to message a patient you have seen."
        }
      />
    </div>
  );
}
