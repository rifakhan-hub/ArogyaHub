import { ArrowLeft, ArrowRight, Check, MailCheck, PartyPopper, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  confirmDoctorMfa,
  registerDoctor,
  sendEmailCode,
  startDoctorMfa,
  verifyEmailCode,
} from "@/api/auth";
import type { ApiError } from "@/api/client";
import type { MfaSetup } from "@/api/types";
import { Button, buttonClass } from "@/components/ui/Button";
import { DetailList } from "@/components/ui/Modal";
import { OtpInput } from "@/components/ui/OtpInput";
import {
  AboutFields,
  EMPTY_PROFILE,
  ProfessionalFields,
  type ProfileErrors,
  type ProfileForm,
  toProfileInput,
  validateAbout,
  validateProfessional,
} from "@/features/doctor/profileForm";
import { BackupCodes } from "@/features/security/BackupCodes";
import { MfaSetupPanel } from "@/features/security/MfaSetupPanel";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import {
  type AccountErrors,
  AccountFields,
  EMPTY_ACCOUNT,
  toAccountInput,
  validateAccount,
} from "./accountFields";
import { loginLink, ServerError } from "./parts";

const STEPS = ["Account", "Verify email", "Practice", "Authenticator", "Review"];
const ACCOUNT = 0;
const VERIFY = 1;
const PRACTICE = 2;
const AUTHENTICATOR = 3;
const REVIEW = 4;

const EXPIRED = ["EMAIL_NOT_VERIFIED", "VERIFICATION_REQUIRED"];

export function DoctorSignUp() {
  const [step, setStep] = useState(ACCOUNT);
  const [account, setAccount] = useState(EMPTY_ACCOUNT);
  const [accountErrors, setAccountErrors] = useState<AccountErrors>({});
  const [profile, setProfile] = useState<ProfileForm>(EMPTY_PROFILE);
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [verified, setVerified] = useState<{ email: string; token: string } | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [mfaToken, setMfaToken] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const email = account.email.trim().toLowerCase();

  function go(next: number) {
    setNotice("");
    setStep(next);
  }

  function startOver(message: string) {
    setVerified(null);
    setSetup(null);
    setMfaToken("");
    setStep(ACCOUNT);
    setNotice(message);
  }

  async function sendCode() {
    setBusy(true);
    setNotice("");
    try {
      const sent = await sendEmailCode(email);
      setResendAt(Date.now() + sent.resend_in * 1000);
      go(VERIFY);
    } catch (err) {
      const error = err as ApiError;
      if (error.code === "EMAIL_TAKEN") {
        setAccountErrors({ email: error.message });
        go(ACCOUNT);
      } else if (error.code === "CODE_RECENTLY_SENT") go(VERIFY);
      else if (error.code === "VALIDATION_ERROR") {
        setAccountErrors({
          email: "This email address can't receive mail. Check it and try again.",
        });
      } else setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  function submitAccount(e: React.FormEvent) {
    e.preventDefault();
    const found = validateAccount(account);
    setAccountErrors(found);
    if (Object.keys(found).length) return;
    if (verified?.email === email) go(PRACTICE);
    else sendCode();
  }

  function emailVerified(token: string) {
    if (verified?.email !== email) {
      setSetup(null);
      setMfaToken("");
    }
    setVerified({ email, token });
    go(PRACTICE);
  }

  function submitPractice(e: React.FormEvent) {
    e.preventDefault();
    const found = { ...validateProfessional(profile), ...validateAbout(profile) };
    setProfileErrors(found);
    if (Object.keys(found).length) return;
    if (mfaToken) go(REVIEW);
    else openAuthenticator();
  }

  async function openAuthenticator() {
    go(AUTHENTICATOR);
    if (setup) return;
    try {
      setSetup(await startDoctorMfa(verified!.token));
    } catch (err) {
      const error = err as ApiError;
      if (EXPIRED.includes(error.code)) startOver(error.message);
      else setNotice(error.message);
    }
  }

  async function confirmAuthenticator(code: string) {
    try {
      setMfaToken(await confirmDoctorMfa(setup!.setup_token, code));
      go(REVIEW);
    } catch (err) {
      if ((err as ApiError).code === "SETUP_EXPIRED") {
        setSetup(await startDoctorMfa(verified!.token));
      }
      throw err;
    }
  }

  async function submitAll(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmed) {
      setNotice("Tick the box to confirm your details.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const result = await registerDoctor({
        ...toAccountInput(account),
        ...toProfileInput(profile),
        email_token: verified!.token,
        mfa_token: mfaToken,
      });
      setBackupCodes(result.backup_codes);
    } catch (err) {
      const error = err as ApiError;
      if (error.code === "EMAIL_TAKEN" || error.code === "PHONE_TAKEN") {
        setAccountErrors({ [error.code === "EMAIL_TAKEN" ? "email" : "phone"]: error.message });
        go(ACCOUNT);
      } else if (error.code === "LICENSE_TAKEN") {
        setProfileErrors({ license_number: error.message });
        go(PRACTICE);
      } else if (EXPIRED.includes(error.code)) startOver(error.message);
      else setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (backupCodes) {
    return <Finished name={account.name.trim()} email={email} codes={backupCodes} />;
  }

  const setProfileField = (key: keyof ProfileForm, value: string) =>
    setProfile((p) => ({ ...p, [key]: value }));

  return (
    <div className="mt-6 flex flex-col gap-6">
      <Stepper step={step} />

      <div key={step} className="animate-slide-in-right flex flex-col gap-5">
        {step === ACCOUNT && (
          <form onSubmit={submitAccount} noValidate className="flex flex-col gap-5">
            <StepTitle
              title="Create your login"
              body="You'll use this email and password to log in."
            />
            <ServerError message={notice} />
            <AccountFields
              idPrefix="doctor"
              form={account}
              errors={accountErrors}
              onChange={setAccount}
            />
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              {verified?.email === email ? "Continue" : "Send code to my email"}
              <ArrowRight aria-hidden />
            </Button>
          </form>
        )}

        {step === VERIFY && (
          <VerifyEmail
            email={email}
            resendAt={resendAt}
            onResend={sendCode}
            onVerified={emailVerified}
            onBack={() => go(ACCOUNT)}
          />
        )}

        {step === PRACTICE && (
          <form onSubmit={submitPractice} noValidate className="flex flex-col gap-5">
            <StepTitle
              title="Your practice"
              body="An admin checks your licence with your medical council before patients can book you."
            />
            <ProfessionalFields form={profile} errors={profileErrors} onChange={setProfileField} />
            <AboutFields form={profile} errors={profileErrors} onChange={setProfileField} />
            <StepButtons onBack={() => go(VERIFY)} />
          </form>
        )}

        {step === AUTHENTICATOR && (
          <div className="flex flex-col gap-5">
            <StepTitle
              title="Secure your account"
              body="Doctors log in with a password and a code from an authenticator app. This keeps patient records safe even if your password leaks."
            />
            <ServerError message={notice} />
            <MfaSetupPanel
              setup={notice ? null : setup}
              onVerify={confirmAuthenticator}
              submitLabel="Verify code"
            />
            <Button variant="ghost" className="self-start" onClick={() => go(PRACTICE)}>
              <ArrowLeft aria-hidden />
              Back
            </Button>
          </div>
        )}

        {step === REVIEW && (
          <form onSubmit={submitAll} noValidate className="flex flex-col gap-5">
            <StepTitle
              title="Check and send"
              body="Make sure everything is right before you send it for review."
            />
            <Summary
              title="Account"
              onEdit={() => go(ACCOUNT)}
              items={[
                ["Name", account.name.trim()],
                ["Email", <Verified key="email" text={email} />],
                ["Phone", account.phone.trim() || "Not given"],
                ["City", account.city.trim() || "Not given"],
                ["Authenticator app", <Verified key="mfa" text="Set up" />],
              ]}
            />
            <Summary
              title="Practice"
              onEdit={() => go(PRACTICE)}
              items={[
                ["Speciality", profile.specialization],
                ["Licence number", profile.license_number.trim()],
                ["Medical council", profile.council.trim()],
                ["Experience", `${profile.experience_years.trim()} years`],
                ["Fee", formatINR(Number(profile.consultation_fee))],
                ["Qualifications", profile.qualifications.trim()],
              ]}
            />
            <label className="text-small flex items-start gap-3">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="accent-primary mt-0.5 size-4"
              />
              I confirm these details are correct and my medical registration is valid.
            </label>
            <ServerError message={notice} />
            <StepButtons
              onBack={() => go(AUTHENTICATOR)}
              label="Submit for review"
              loading={busy}
            />
          </form>
        )}
      </div>
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <div>
      <p className="text-small text-muted mb-2 sm:hidden" aria-hidden>
        Step {step + 1} of {STEPS.length} · {STEPS[step]}
      </p>
      <ol aria-label="Sign-up steps" className="flex gap-2">
        {STEPS.map((label, i) => (
          <li
            key={label}
            aria-current={i === step ? "step" : undefined}
            className="flex flex-1 flex-col gap-2"
          >
            <span className="bg-surface-muted h-1.5 overflow-hidden rounded-full">
              <span
                className={cn(
                  "bg-primary block h-full rounded-full transition-[width] duration-500 ease-out",
                  i <= step ? "w-full" : "w-0",
                )}
              />
            </span>
            <span
              className={cn(
                "text-caption flex items-center gap-1 max-sm:sr-only",
                i === step ? "text-primary font-semibold" : i < step ? "text-text" : "text-subtle",
              )}
            >
              {i < step && <Check className="size-3.5" aria-hidden />}
              {label}
              {i < step && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepTitle({ title, body }: { title: string; body: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-h4 font-semibold">{title}</h3>
      <p className="text-small text-muted mt-1">{body}</p>
    </div>
  );
}

function StepButtons({
  onBack,
  label = "Continue",
  loading,
}: {
  onBack: () => void;
  label?: string;
  loading?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Button variant="ghost" onClick={onBack}>
        <ArrowLeft aria-hidden />
        Back
      </Button>
      <Button type="submit" size="lg" loading={loading}>
        {label}
        <ArrowRight aria-hidden />
      </Button>
    </div>
  );
}

function VerifyEmail({
  email,
  resendAt,
  onResend,
  onVerified,
  onBack,
}: {
  email: string;
  resendAt: number;
  onResend: () => Promise<void>;
  onVerified: (token: string) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function check(value: string) {
    if (value.length !== 6) {
      setError("Enter the 6-digit code from the email");
      return;
    }
    setChecking(true);
    setError("");
    try {
      onVerified(await verifyEmailCode(email, value));
    } catch (err) {
      setError((err as ApiError).message);
      setCode("");
      setChecking(false);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        check(code);
      }}
    >
      <div className="flex items-start gap-3">
        <span className="bg-info-soft text-info flex size-10 shrink-0 items-center justify-center rounded-lg">
          <MailCheck className="size-5" aria-hidden />
        </span>
        <StepTitle
          title="Check your email"
          body={
            <>
              We sent a 6-digit code to <strong className="text-text">{email}</strong>. It expires
              in 10 minutes.
            </>
          }
        />
      </div>
      <OtpInput
        label="Email code"
        value={code}
        invalid={!!error}
        disabled={checking}
        focusFirst
        onChange={(value) => {
          setCode(value);
          setError("");
          if (value.length === 6) check(value);
        }}
      />
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
      <p className="text-small text-muted">
        Didn't get it? Check your spam folder or{" "}
        {wait > 0 ? (
          <span>send a new code in {wait}s</span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCode("");
              setError("");
              onResend();
            }}
            className="text-primary font-semibold hover:underline"
          >
            send a new code
          </button>
        )}
        .
      </p>
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft aria-hidden />
          Change email
        </Button>
        <Button type="submit" size="lg" loading={checking}>
          Verify email
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </form>
  );
}

function Summary({
  title,
  items,
  onEdit,
}: {
  title: string;
  items: [string, React.ReactNode][];
  onEdit: () => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-body font-semibold">{title}</h4>
        <Button
          variant="ghost"
          size="sm"
          onClick={onEdit}
          aria-label={`Edit ${title.toLowerCase()}`}
        >
          <Pencil aria-hidden />
          Edit
        </Button>
      </div>
      <DetailList items={items} />
    </div>
  );
}

function Verified({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {text}
      <span className="bg-success-soft text-success text-caption inline-flex items-center gap-1 rounded-full px-2 font-medium">
        <Check className="size-3" aria-hidden />
        Verified
      </span>
    </span>
  );
}

function Finished({ name, email, codes }: { name: string; email: string; codes: string[] }) {
  const [saved, setSaved] = useState(false);

  return (
    <div className="animate-pop-in mt-6 flex flex-col gap-5" role="status">
      <span className="bg-success-soft text-success flex size-12 items-center justify-center rounded-lg">
        <PartyPopper className="size-6" strokeWidth={1.75} aria-hidden />
      </span>
      <div>
        <h3 className="text-h3 font-semibold">Profile sent for review</h3>
        <p className="text-body text-muted mt-1">
          Thank you, {name}. Your email is verified and your account is protected with your
          authenticator app. We'll check your licence and let you know.
        </p>
      </div>
      <BackupCodes codes={codes} />
      <label className="text-small flex items-start gap-3">
        <input
          type="checkbox"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
          className="accent-primary mt-0.5 size-4"
        />
        I've saved my backup codes somewhere safe.
      </label>
      {saved ? (
        <Link to={loginLink(email)} className={cn(buttonClass("primary", "lg"), "self-start")}>
          Go to log in
          <ArrowRight aria-hidden />
        </Link>
      ) : (
        <Button size="lg" className="self-start" disabled>
          Go to log in
        </Button>
      )}
    </div>
  );
}
