import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import type { ApiError } from "@/api/client";
import type { Role, User } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Logo } from "@/components/ui/Logo";
import { OtpInput } from "@/components/ui/OtpInput";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useAuth } from "@/hooks/useAuth";
import { HOME_PATH } from "@/lib/roles";
import { isEmail } from "@/lib/validators";
import { RibbonMotif } from "./RibbonMotif";

export default function LoginPage() {
  const { user, signIn, finishSignIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const startPage = (role: Role) => {
    const next = searchParams.get("next");
    return next?.startsWith(HOME_PATH[role]) ? next : HOME_PATH[role];
  };

  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mfaToken, setMfaToken] = useState("");

  if (user && !submitting) return <Navigate to={startPage(user.role)} replace />;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const newErrors = {
      email: isEmail(email) ? undefined : "Enter an email address, like name@example.com",
      password: password ? undefined : "Enter your password",
    };
    setErrors(newErrors);
    if (newErrors.email || newErrors.password) return;

    setSubmitting(true);
    setServerError("");
    try {
      const result = await signIn(email, password);
      if ("user" in result) {
        navigate(startPage(result.user.role), { replace: true });
        return;
      }
      setMfaToken(result.mfaToken);
      setPassword("");
    } catch (err) {
      setServerError((err as Error).message);
    }
    setSubmitting(false);
  }

  function signedIn(signedInUser: User) {
    navigate(startPage(signedInUser.role), { replace: true });
  }

  function backToPassword(message = "") {
    setMfaToken("");
    setServerError(message);
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[5fr_7fr]">
      <section className="hidden flex-col justify-between bg-stone-800 p-10 text-stone-50 lg:flex xl:p-14">
        <Link to="/" aria-label="AarogyaHub home">
          <Logo subtitle="Online doctor consultations" />
        </Link>
        <div className="flex max-w-lg flex-col gap-10">
          <div>
            <h1 className="text-h1 text-stone-50">
              See a verified doctor today, without leaving home.
            </h1>
            <p className="text-body-lg mt-4 text-stone-300">
              Book consultations, keep your reports in one place, and pick up where you left off.
            </p>
          </div>
          <RibbonMotif />
        </div>
        <p className="text-small flex items-center gap-2 text-stone-400">
          <ShieldCheck className="size-4" strokeWidth={1.75} aria-hidden />
          Your data stays private. Sign out on shared computers.
        </p>
      </section>

      <main className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <span className="lg:invisible">
            <Link to="/" aria-label="AarogyaHub home">
              <Logo onDark={false} subtitle="Online doctor consultations" />
            </Link>
          </span>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          {mfaToken ? (
            <CodeStep
              mfaToken={mfaToken}
              finishSignIn={finishSignIn}
              onSignedIn={signedIn}
              onBack={backToPassword}
            />
          ) : (
            <>
              <span className="bg-primary-soft text-primary mb-6 flex size-12 items-center justify-center rounded-lg">
                <Lock className="size-6" strokeWidth={1.75} aria-hidden />
              </span>
              <h2 className="text-h2 max-sm:text-h3">Log in to AarogyaHub</h2>
              <p className="text-body text-muted mt-2">
                For patients, doctors and the AarogyaHub team.
              </p>

              <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-5">
                {serverError && (
                  <div
                    role="alert"
                    className="bg-danger-soft text-small text-sindoor-700 dark:text-sindoor-200 flex items-start gap-2.5 rounded-md p-3"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {serverError}
                  </div>
                )}
                <Field label="Email" id="email" error={errors.email}>
                  <Input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>
                <div className="relative">
                  <Field label="Password" id="password" error={errors.password}>
                    <Input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      className="pr-11"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </Field>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="text-subtle hover:bg-surface-muted hover:text-text absolute top-[30px] right-1 inline-flex size-9 items-center justify-center rounded-md"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden />
                    ) : (
                      <Eye className="size-4" aria-hidden />
                    )}
                  </button>
                </div>
                <Button type="submit" size="lg" className="mt-1 w-full" loading={submitting}>
                  {submitting ? "Logging in…" : "Log in"}
                </Button>
              </form>

              <p className="text-small text-muted mt-6 text-center">
                New to AarogyaHub?{" "}
                <Link to="/register" className="text-primary font-semibold hover:underline">
                  Create an account
                </Link>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function CodeStep({
  mfaToken,
  finishSignIn,
  onSignedIn,
  onBack,
}: {
  mfaToken: string;
  finishSignIn: (mfaToken: string, code: string) => Promise<User>;
  onSignedIn: (user: User) => void;
  onBack: (message?: string) => void;
}) {
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  async function check(value: string) {
    const clean = value.trim();
    if (useBackup ? clean.replace("-", "").length !== 8 : clean.length !== 6) {
      setError(useBackup ? "Enter a backup code, like a1b2-c3d4" : "Enter the 6-digit code");
      return;
    }
    setChecking(true);
    setError("");
    try {
      onSignedIn(await finishSignIn(mfaToken, clean));
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.code === "MFA_EXPIRED") onBack(apiError.message);
      setError(apiError.message);
      setCode("");
      setChecking(false);
    }
  }

  function switchMode() {
    setUseBackup(!useBackup);
    setCode("");
    setError("");
  }

  return (
    <div className="animate-slide-in-right">
      <span className="bg-primary-soft text-primary mb-6 flex size-12 items-center justify-center rounded-lg">
        <ShieldCheck className="size-6" strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="text-h2 max-sm:text-h3">Two-step verification</h2>
      <p className="text-body text-muted mt-2">
        {useBackup
          ? "Enter one of the backup codes you saved when you set up your app."
          : "Open your authenticator app and enter the 6-digit code for AarogyaHub."}
      </p>

      <form
        noValidate
        className="mt-6 flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          check(code);
        }}
      >
        {useBackup ? (
          <Field label="Backup code" id="backup-code" error={error}>
            <Input
              autoComplete="off"
              placeholder="xxxx-xxxx"
              className="font-mono tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
        ) : (
          <div className="flex flex-col gap-2">
            <OtpInput
              label="Authenticator code"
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
              <p role="alert" className="text-small text-danger flex items-start gap-1.5">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" loading={checking}>
          Verify and log in
        </Button>
      </form>

      <div className="mt-6 flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => onBack()}>
          <ArrowLeft aria-hidden />
          Back
        </Button>
        <button
          type="button"
          onClick={switchMode}
          className="text-small text-primary font-semibold hover:underline"
        >
          {useBackup ? "Use my authenticator app" : "Use a backup code instead"}
        </button>
      </div>
    </div>
  );
}
