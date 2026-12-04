import { api, setAccessToken } from "./client";
import type {
  AccountInput,
  DoctorSignupInput,
  DoctorSignupResult,
  EmailCodeSent,
  MfaChallenge,
  MfaSetup,
  TokenResponse,
  User,
} from "./types";

export type LoginResult = { user: User } | { mfaToken: string };

export async function register(input: AccountInput) {
  const res = await api.post<User>("/auth/register", input);
  return res.data;
}

export async function sendEmailCode(email: string) {
  const res = await api.post<EmailCodeSent>("/auth/email-code", { email });
  return res.data;
}

export async function verifyEmailCode(email: string, code: string) {
  const res = await api.post<{ email_token: string }>("/auth/email-code/verify", { email, code });
  return res.data.email_token;
}

export async function startDoctorMfa(emailToken: string) {
  const res = await api.post<MfaSetup>("/auth/register/doctor/mfa", { email_token: emailToken });
  return res.data;
}

export async function confirmDoctorMfa(setupToken: string, code: string) {
  const res = await api.post<{ mfa_token: string }>("/auth/register/doctor/mfa/verify", {
    setup_token: setupToken,
    code,
  });
  return res.data.mfa_token;
}

export async function registerDoctor(input: DoctorSignupInput) {
  const res = await api.post<DoctorSignupResult>("/auth/register/doctor", input);
  return res.data;
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const res = await api.post<TokenResponse | MfaChallenge>("/auth/login", { email, password });
  if ("mfa_required" in res.data) return { mfaToken: res.data.mfa_token };
  setAccessToken(res.data.access_token);
  return { user: res.data.user };
}

export async function loginWithCode(mfaToken: string, code: string) {
  const res = await api.post<TokenResponse>("/auth/login/mfa", { mfa_token: mfaToken, code });
  setAccessToken(res.data.access_token);
  return res.data.user;
}

export async function logout() {
  try {
    await api.post("/auth/logout");
  } finally {
    setAccessToken(null);
  }
}

export { refreshAccessToken as refresh } from "./client";
