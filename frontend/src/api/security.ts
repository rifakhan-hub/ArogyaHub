import { api } from "./client";
import type { MfaSetup } from "./types";

export async function startMfaSetup() {
  const res = await api.post<MfaSetup>("/auth/mfa/setup");
  return res.data;
}

export async function enableMfa(setupToken: string, code: string) {
  const res = await api.post<{ backup_codes: string[] }>("/auth/mfa/enable", {
    setup_token: setupToken,
    code,
  });
  return res.data.backup_codes;
}

export async function disableMfa(password: string, code: string) {
  await api.post("/auth/mfa/disable", { password, code });
}

export async function newBackupCodes(code: string) {
  const res = await api.post<{ backup_codes: string[] }>("/auth/mfa/backup-codes", { code });
  return res.data.backup_codes;
}
