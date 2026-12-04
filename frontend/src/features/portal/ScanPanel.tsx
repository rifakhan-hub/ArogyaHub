import { Check, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { analyseScan, reviewSuggestion } from "@/api/ai";
import type { ApiError } from "@/api/client";
import type { AiSuggestion, DicomStudy, ScanFindings } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { DetailList, PanelBody, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { useApi } from "@/hooks/useApi";
import { formatDate, formatDateTime } from "@/lib/dates";
import { FractureCheckSection } from "./FractureCheckSection";

const STATUS_TONES = { pending: "info", accepted: "success", rejected: "danger" } as const;
const CONFIDENCE_TONES = { low: "warning", medium: "info", high: "success" } as const;

interface ScanPanelProps {
  scan: { id: string; title: string } | null;
  isDoctor: boolean;
  onClose: () => void;
}

export function ScanPanel({ scan, isDoctor, onClose }: ScanPanelProps) {
  return (
    <SidePanel open={scan !== null} onClose={onClose} label={scan ? `Scan ${scan.title}` : "Scan"}>
      {scan && <ScanDetails key={scan.id} scan={scan} isDoctor={isDoctor} />}
    </SidePanel>
  );
}

function ScanDetails({
  scan,
  isDoctor,
}: {
  scan: { id: string; title: string };
  isDoctor: boolean;
}) {
  const study = useApi<DicomStudy>(`/reports/${scan.id}/dicom`);
  const suggestions = useApi<AiSuggestion<ScanFindings>[]>(`/reports/${scan.id}/dicom/ai`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      if (success) toast.success(success);
      suggestions.reload();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PanelHeader>
        <h2 className="text-h3 font-semibold">{scan.title}</h2>
        <p className="text-small text-muted">DICOM scan</p>
      </PanelHeader>
      <PanelBody>
        {study.error ? (
          <ErrorMessage error={study.error} />
        ) : !study.data ? (
          <Spinner />
        ) : (
          <DetailList
            items={[
              ["Type", study.data.modality ?? "—"],
              ["Body part", study.data.body_part ?? "—"],
              ["Study", study.data.description ?? "—"],
              ["Date", study.data.study_date ? formatDate(study.data.study_date) : "—"],
              ["Series", String(study.data.series_count)],
              ["Images", String(study.data.instance_count)],
            ]}
          />
        )}

        <FractureCheckSection reportId={scan.id} isDoctor={isDoctor} />

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-small text-subtle font-semibold">AI findings</h3>
            {isDoctor && (
              <Button
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() =>
                  run(() => analyseScan(scan.id), "AI analysis ready. Review it below.")
                }
              >
                <Sparkles aria-hidden /> Analyse with AI
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="text-small text-danger">
              {error}
            </p>
          )}
          {!suggestions.data ? (
            suggestions.error ? null : (
              <Spinner />
            )
          ) : suggestions.data.length === 0 ? (
            <p className="text-small text-muted">
              {isDoctor
                ? "No AI analysis yet. AI looks at one image and drafts findings for you to accept or reject."
                : "No reviewed AI findings for this scan."}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {suggestions.data.map((s) => (
                <li key={s.id}>
                  <FindingsCard
                    suggestion={s}
                    isDoctor={isDoctor}
                    busy={busy}
                    onReview={(decision) =>
                      run(
                        () => reviewSuggestion(s.id, decision),
                        decision === "accept" ? "Findings accepted" : "Findings rejected",
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </PanelBody>
    </>
  );
}

function FindingsCard({
  suggestion,
  isDoctor,
  busy,
  onReview,
}: {
  suggestion: AiSuggestion<ScanFindings>;
  isDoctor: boolean;
  busy: boolean;
  onReview: (decision: "accept" | "reject") => void;
}) {
  const findings = suggestion.content;
  return (
    <article
      aria-label={`AI findings from ${formatDateTime(suggestion.created_at)}`}
      className="border-border bg-surface shadow-1 flex flex-col gap-3 rounded-xl border p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="text-primary size-4" aria-hidden />
        {isDoctor ? (
          <Badge tone={STATUS_TONES[suggestion.status]}>{suggestion.status}</Badge>
        ) : (
          <span className="text-small font-semibold">
            AI findings, reviewed by {suggestion.doctor_name}
          </span>
        )}
        <Badge tone={CONFIDENCE_TONES[findings.confidence]}>{findings.confidence} confidence</Badge>
        <span className="text-caption text-muted ml-auto">
          {formatDateTime(suggestion.created_at)}
        </span>
      </div>
      <p className="text-body font-semibold">{findings.impression}</p>
      {findings.findings.length > 0 && (
        <ul className="text-small list-disc pl-5">
          {findings.findings.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      {findings.limitations && (
        <p className="text-caption text-muted">Limits: {findings.limitations}</p>
      )}
      {isDoctor && suggestion.status === "pending" && (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => onReview("accept")}>
            <Check aria-hidden /> Accept
          </Button>
          <Button
            variant="danger-outline"
            size="sm"
            disabled={busy}
            onClick={() => onReview("reject")}
          >
            <X aria-hidden /> Reject
          </Button>
        </div>
      )}
    </article>
  );
}
