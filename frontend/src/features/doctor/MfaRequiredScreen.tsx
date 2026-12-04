import { ArrowRight, LogOut, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { ApiError } from "@/api/client";
import { enableMfa, startMfaSetup } from "@/api/security";
import type { MfaSetup } from "@/api/types";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { BackupCodes } from "@/features/security/BackupCodes";
import { MfaSetupPanel } from "@/features/security/MfaSetupPanel";
import { ServerError } from "@/features/auth/parts";

export function MfaRequiredScreen({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    startMfaSetup()
      .then(setSetup)
      .catch((err: ApiError) => setError(err.message));
  }, []);

  async function verify(code: string) {
    setCodes(await enableMfa(setup!.setup_token, code));
  }

  return (
    <div className="text-text min-h-dvh">
      <title>Secure your account · AarogyaHub</title>
      <header className="border-border bg-surface border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link to="/" aria-label="AarogyaHub home">
            <Logo onDark={false} subtitle="Doctor portal" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/logout" className={buttonClass("ghost", "sm")}>
              <LogOut aria-hidden />
              Log out
            </Link>
          </div>
        </div>
      </header>

      <main className="animate-page mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-12">
        <Card className="flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <span className="bg-primary-soft text-primary flex size-12 shrink-0 items-center justify-center rounded-lg">
              <ShieldCheck className="size-6" strokeWidth={1.75} aria-hidden />
            </span>
            <div>
              <h1 className="text-h2 max-sm:text-h3">Secure your account</h1>
              <p className="text-body text-muted mt-1">
                Doctors now log in with a password and a code from an authenticator app. It takes a
                minute and keeps patient records safe.
              </p>
            </div>
          </div>
          <ServerError message={error} />
          {codes ? (
            <>
              <BackupCodes codes={codes} />
              <Button size="lg" className="self-start" onClick={onDone}>
                Continue to my portal
                <ArrowRight aria-hidden />
              </Button>
            </>
          ) : (
            !error && <MfaSetupPanel setup={setup} onVerify={verify} />
          )}
        </Card>
      </main>
    </div>
  );
}
