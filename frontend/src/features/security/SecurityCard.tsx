import { ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { disableMfa, enableMfa, newBackupCodes, startMfaSetup } from "@/api/security";
import type { MfaSetup, MfaStatus } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { useApi } from "@/hooks/useApi";
import { BackupCodes } from "./BackupCodes";
import { MfaSetupPanel } from "./MfaSetupPanel";

type Mode = "idle" | "setup" | "disable" | "renew";

export function SecurityCard() {
  const { data: status, reload } = useApi<MfaStatus>("/auth/mfa");
  const [mode, setMode] = useState<Mode>("idle");
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  async function begin() {
    setCodes(null);
    setSetup(null);
    setMode("setup");
    try {
      setSetup(await startMfaSetup());
    } catch (err) {
      toast.error((err as ApiError).message);
      setMode("idle");
    }
  }

  async function turnOn(code: string) {
    const fresh = await enableMfa(setup!.setup_token, code);
    setCodes(fresh);
    setMode("idle");
    toast.success("Two-step sign-in is on");
    reload();
  }

  function finished(fresh?: string[]) {
    setCodes(fresh ?? null);
    setMode("idle");
    reload();
  }

  return (
    <Card className="p-6">
      <section aria-labelledby="security-heading" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
              {status?.enabled ? (
                <ShieldCheck className="size-5" aria-hidden />
              ) : (
                <ShieldOff className="size-5" aria-hidden />
              )}
            </span>
            <div>
              <h2 id="security-heading" className="text-h4 font-semibold">
                Two-step sign-in
              </h2>
              <p className="text-small text-muted">
                Ask for a code from your authenticator app each time you log in.
              </p>
            </div>
          </div>
          {status && (
            <Badge tone={status.enabled ? "success" : "neutral"}>
              {status.enabled ? "On" : "Off"}
            </Badge>
          )}
        </div>

        {!status ? (
          <Spinner />
        ) : mode === "setup" ? (
          <div className="animate-fade-in flex flex-col gap-4">
            <MfaSetupPanel setup={setup} onVerify={turnOn} />
            <Button variant="ghost" className="self-start" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        ) : mode === "disable" ? (
          <ConfirmForm
            withPassword
            label="Turn off"
            danger
            onCancel={() => setMode("idle")}
            onSubmit={async (code, password) => {
              await disableMfa(password, code);
              toast.success("Two-step sign-in is off");
              finished();
            }}
          />
        ) : mode === "renew" ? (
          <ConfirmForm
            label="Get new codes"
            onCancel={() => setMode("idle")}
            onSubmit={async (code) => finished(await newBackupCodes(code))}
          />
        ) : (
          <div className="flex flex-col gap-4">
            {codes && <BackupCodes codes={codes} />}
            {status.enabled ? (
              <>
                <p className="text-small text-muted">
                  {status.backup_codes_left} of 8 backup codes left.
                  {status.required && " Doctors have to keep two-step sign-in on."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setMode("renew")}>
                    Get new backup codes
                  </Button>
                  {!status.required && (
                    <Button variant="danger-outline" onClick={() => setMode("disable")}>
                      Turn off
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <Button className="self-start" onClick={begin}>
                <ShieldCheck aria-hidden />
                Turn on two-step sign-in
              </Button>
            )}
          </div>
        )}
      </section>
    </Card>
  );
}

function ConfirmForm({
  label,
  withPassword,
  danger,
  onSubmit,
  onCancel,
}: {
  label: string;
  withPassword?: boolean;
  danger?: boolean;
  onSubmit: (code: string, password: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if ((withPassword && !password) || !code.trim()) {
      setError("Fill in both boxes");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSubmit(code.trim(), password);
    } catch (err) {
      setError((err as ApiError).message);
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="animate-fade-in flex flex-col gap-4 sm:max-w-sm"
    >
      {withPassword && (
        <Field label="Password" id="mfa-password">
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      )}
      <Field label="Code from your app or a backup code" id="mfa-code">
        <Input
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </Field>
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant={danger ? "danger" : "primary"} loading={saving}>
          {label}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
