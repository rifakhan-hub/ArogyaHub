import { Check, Sparkles, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { draftPrescription, reviewSuggestion } from "@/api/ai";
import type { ApiError } from "@/api/client";
import type { AiSuggestion, PrescriptionDraft } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { MedicineTable } from "@/features/portal/MedicineTable";

interface AiPrescriptionDraftProps {
  appointmentId: string;
  symptoms: string;
  diagnosis: string;
  onAccept: (draft: PrescriptionDraft) => void;
}

export function AiPrescriptionDraft({
  appointmentId,
  symptoms,
  diagnosis,
  onAccept,
}: AiPrescriptionDraftProps) {
  const [suggestion, setSuggestion] = useState<AiSuggestion<PrescriptionDraft> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function suggest() {
    setBusy(true);
    setError("");
    try {
      setSuggestion(await draftPrescription(appointmentId, symptoms.trim(), diagnosis.trim()));
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function review(decision: "accept" | "reject") {
    if (!suggestion) return;
    setBusy(true);
    try {
      await reviewSuggestion(suggestion.id, decision);
      if (decision === "accept") {
        onAccept(suggestion.content);
        toast.success("AI draft added. Check every line before you save.");
      }
      setSuggestion(null);
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  if (!suggestion) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          loading={busy}
          disabled={diagnosis.trim().length < 2}
          onClick={suggest}
        >
          <Sparkles aria-hidden /> Suggest prescription with AI
        </Button>
        {diagnosis.trim().length < 2 && (
          <p className="text-caption text-subtle">Write the diagnosis first.</p>
        )}
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  const draft = suggestion.content;
  return (
    <section
      aria-label="AI prescription draft"
      className="border-primary/40 bg-primary-soft flex flex-col gap-3 rounded-xl border p-4"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="text-primary size-4" aria-hidden />
        <h4 className="text-small font-semibold">AI draft</h4>
        <span className="text-caption text-muted">· Check every medicine before saving</span>
      </div>
      <MedicineTable medicines={draft.medicines} />
      {draft.advice && <p className="text-small">Advice: {draft.advice}</p>}
      {draft.follow_up_days && (
        <p className="text-small">Follow-up in {draft.follow_up_days} days</p>
      )}
      {draft.warnings.length > 0 && (
        <ul className="bg-haldi-50 text-small flex flex-col gap-1 rounded-lg p-3 text-stone-800">
          {draft.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2">
              <TriangleAlert className="text-haldi-600 mt-0.5 size-4 shrink-0" aria-hidden />
              {warning}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button size="sm" loading={busy} onClick={() => review("accept")}>
          <Check aria-hidden /> Accept
        </Button>
        <Button variant="danger-outline" size="sm" disabled={busy} onClick={() => review("reject")}>
          <X aria-hidden /> Reject
        </Button>
      </div>
    </section>
  );
}
