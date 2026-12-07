import { api } from "./client";
import type { Doctor, KbArticle, KbArticleInput, User } from "./types";

export async function verifyDoctor(id: string, action: "approve" | "reject", reason?: string) {
  const res = await api.post<Doctor>(`/admin/doctors/${id}/verify`, { action, reason });
  return res.data;
}

export async function setPatientBlocked(id: string, blocked: boolean, reason?: string) {
  const res = await api.patch<User>(`/admin/patients/${id}/block`, { blocked, reason });
  return res.data;
}

export async function saveArticle(id: string | null, input: KbArticleInput) {
  const res = id
    ? await api.put<KbArticle>(`/admin/kb/articles/${id}`, input)
    : await api.post<KbArticle>("/admin/kb/articles", input);
  return res.data;
}

export async function setArticlePublished(id: string, publish: boolean) {
  const res = await api.post<KbArticle>(
    `/admin/kb/articles/${id}/${publish ? "publish" : "unpublish"}`,
  );
  return res.data;
}

export async function deleteArticle(id: string) {
  await api.delete(`/admin/kb/articles/${id}`);
}

export async function downloadAuditLog(params: Record<string, string>) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
  const res = await api.get<Blob>("/admin/audit/export", { params: clean, responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = `aarogyahub-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
