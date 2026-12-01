import { api } from "./client";
import type { AiSuggestion, ChatReply, PrescriptionDraft, ScanFindings } from "./types";

export async function askAssistant(message: string) {
  const res = await api.post<ChatReply>("/ai/chat", { message });
  return res.data;
}

export async function draftPrescription(
  appointmentId: string,
  symptoms: string,
  diagnosis: string,
) {
  const res = await api.post<AiSuggestion<PrescriptionDraft>>(
    `/appointments/${appointmentId}/consultation/ai/prescription`,
    { symptoms, diagnosis },
  );
  return res.data;
}

export async function analyseScan(reportId: string) {
  const res = await api.post<AiSuggestion<ScanFindings>>(`/reports/${reportId}/dicom/ai`);
  return res.data;
}

export async function loadScanPreview(reportId: string) {
  const res = await api.get<Blob>(`/reports/${reportId}/dicom/preview`, { responseType: "blob" });
  return URL.createObjectURL(res.data);
}

export async function reviewSuggestion(id: string, decision: "accept" | "reject") {
  const res = await api.post<AiSuggestion>(`/ai/suggestions/${id}/${decision}`);
  return res.data;
}
