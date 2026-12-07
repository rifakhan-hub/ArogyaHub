import { Bot, SendHorizonal, Sparkles, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { askAssistant } from "@/api/ai";
import { api } from "@/api/client";
import type { ChatReply, DoctorCard, Paginated } from "@/api/types";
import { Avatar } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { bookPath, nextSlotText } from "@/features/public/content";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import { answer, isUrgent, matchSpeciality, SUGGESTIONS } from "./answers";

interface Message {
  from: "assistant" | "you";
  text: string;
  urgent?: boolean;
  doctors?: DoctorCard[];
  sources?: string[];
}

async function fallbackReply(question: string): Promise<ChatReply> {
  const urgent = isUrgent(question);
  const specialization = urgent ? null : matchSpeciality(question);
  const doctors = specialization
    ? (
        await api.get<Paginated<DoctorCard>>("/doctors", {
          params: { specialization, page_size: 3 },
        })
      ).data.items
    : [];
  return { reply: answer(question), urgent, specialization, doctors };
}

const WELCOME: Message = {
  from: "assistant",
  text: "Hi, I'm the AarogyaHub assistant. Ask me about booking a doctor, fees, your reports or how video consultations work.",
};

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, thinking]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || thinking) return;
    setMessages((m) => [...m, { from: "you", text }]);
    setDraft("");
    setThinking(true);
    let reply: ChatReply;
    try {
      reply = await askAssistant(text);
    } catch {
      reply = await fallbackReply(text).catch(() => ({
        reply: answer(text),
        urgent: isUrgent(text),
        specialization: null,
        doctors: [],
      }));
    }
    setMessages((m) => [
      ...m,
      {
        from: "assistant",
        text: reply.reply,
        urgent: reply.urgent,
        doctors: reply.doctors,
        sources: reply.sources,
      },
    ]);
    setThinking(false);
  }

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="AarogyaHub AI assistant"
          className="border-border bg-surface shadow-3 fixed right-6 bottom-24 z-50 flex h-[560px] max-h-[calc(100dvh-8rem)] w-[400px] flex-col overflow-hidden rounded-xl border"
        >
          <div className="border-border flex items-center gap-3 border-b px-5 py-4">
            <span className="bg-primary text-on-primary flex size-10 items-center justify-center rounded-lg">
              <Sparkles className="size-5" aria-hidden />
            </span>
            <div className="flex-1">
              <p className="text-body text-text font-semibold">AarogyaHub AI</p>
              <p className="text-caption text-muted flex items-center gap-1.5">
                <span className="bg-success size-1.5 rounded-full" aria-hidden />
                Online
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="text-subtle hover:bg-surface-muted hover:text-text inline-flex size-9 items-center justify-center rounded-md"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>

          <div
            ref={list}
            className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4"
            aria-live="polite"
          >
            {messages.map((message, i) => (
              <div key={i} className={cn("flex gap-2", message.from === "you" && "justify-end")}>
                {message.from === "assistant" && (
                  <span className="bg-primary-soft text-primary mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full">
                    <Bot className="size-4" aria-hidden />
                  </span>
                )}
                <div className="flex max-w-[85%] flex-col gap-2">
                  <p
                    className={cn(
                      "text-small rounded-2xl px-3.5 py-2.5",
                      message.from === "you"
                        ? "bg-primary text-on-primary rounded-br-sm"
                        : message.urgent
                          ? "border-danger/40 bg-danger-soft text-text rounded-bl-sm border"
                          : "bg-surface-muted text-text rounded-bl-sm",
                    )}
                  >
                    <span className="sr-only">
                      {message.from === "you" ? "You: " : "Assistant: "}
                    </span>
                    {message.urgent && (
                      <span className="text-danger mb-1 flex items-center gap-1.5 font-semibold">
                        <TriangleAlert className="size-4" aria-hidden /> Urgent
                      </span>
                    )}
                    {message.text}
                  </p>
                  {message.sources && message.sources.length > 0 && (
                    <p className="text-caption text-muted px-1">
                      From our help articles: {message.sources.join(", ")}
                    </p>
                  )}
                  {message.doctors && message.doctors.length > 0 && (
                    <ul aria-label="Recommended doctors" className="flex flex-col gap-2">
                      {message.doctors.map((doctor) => (
                        <li
                          key={doctor.id}
                          className="border-border bg-surface shadow-1 flex items-center gap-3 rounded-xl border p-2.5"
                        >
                          <Avatar name={doctor.name} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-small truncate font-semibold">{doctor.name}</p>
                            <p className="text-caption text-muted truncate">
                              {doctor.specialization} · {formatINR(doctor.consultation_fee)} ·{" "}
                              {nextSlotText(doctor.next_slot)}
                            </p>
                          </div>
                          <Link
                            to={bookPath(doctor.id)}
                            className={buttonClass("primary", "sm")}
                            aria-label={`Book ${doctor.name}`}
                          >
                            Book
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ))}
            {thinking && (
              <div className="flex gap-2">
                <span className="bg-primary-soft text-primary flex size-7 items-center justify-center rounded-full">
                  <Bot className="size-4" aria-hidden />
                </span>
                <p
                  className="bg-surface-muted flex items-center gap-1 rounded-2xl rounded-bl-sm px-4 py-3"
                  aria-label="Assistant is typing"
                >
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      className="bg-subtle size-1.5 animate-pulse rounded-full"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </p>
              </div>
            )}

            {messages.length === 1 && (
              <div className="mt-1 flex flex-wrap gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => ask(suggestion)}
                    className="border-border-strong text-caption text-text hover:bg-surface-muted rounded-full border px-3 py-1.5 font-medium"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
            className="border-border border-t p-3"
          >
            <div className="border-border-strong focus-within:border-focus flex items-center gap-2 rounded-md border p-1.5">
              <label htmlFor="assistant-question" className="sr-only">
                Your question
              </label>
              <input
                ref={input}
                id="assistant-question"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask anything about AarogyaHub…"
                autoComplete="off"
                className="text-small text-text placeholder:text-subtle h-10 flex-1 bg-transparent px-2 focus-visible:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim() || thinking}
                aria-label="Send"
                className="bg-primary text-on-primary hover:bg-primary-hover inline-flex size-10 items-center justify-center rounded-md disabled:opacity-40"
              >
                <SendHorizonal className="size-4" aria-hidden />
              </button>
            </div>
            <p className="text-caption text-subtle mt-2 text-center">
              AI assistant · not a doctor · for emergencies call 112
            </p>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? "Close AI assistant" : "Open AI assistant"}
        className="group bg-primary text-on-primary shadow-2 hover:bg-primary-hover fixed right-6 bottom-6 z-50 flex size-14 items-center justify-center rounded-full"
      >
        {open ? <X className="size-6" aria-hidden /> : <Sparkles className="size-6" aria-hidden />}
        {!open && (
          <span className="border-border bg-surface text-small text-text shadow-2 pointer-events-none absolute right-full mr-3 rounded-md border px-3 py-1.5 font-medium whitespace-nowrap opacity-0 group-hover:opacity-100">
            Ask AarogyaHub AI
          </span>
        )}
      </button>
    </>
  );
}
