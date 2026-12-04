import { Check, Copy, Smartphone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import type { MfaSetup } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { OtpInput } from "@/components/ui/OtpInput";
import { Spinner } from "@/components/ui/Spinner";

interface MfaSetupPanelProps {
  setup: MfaSetup | null;
  onVerify: (code: string) => Promise<void>;
  submitLabel?: string;
}

export function MfaSetupPanel({
  setup,
  onVerify,
  submitLabel = "Verify and turn on",
}: MfaSetupPanelProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!setup) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }

  async function verify(value: string) {
    if (value.length !== 6) {
      setError("Enter the 6-digit code from your app");
      return;
    }
    setVerifying(true);
    setError("");
    try {
      await onVerify(value);
    } catch (err) {
      setError((err as ApiError).message);
      setCode("");
    } finally {
      setVerifying(false);
    }
  }

  async function copyKey() {
    await navigator.clipboard.writeText(setup!.secret);
    setCopied(true);
    toast.success("Setup key copied");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:gap-8">
      <div className="flex flex-col items-center gap-3">
        <div className="animate-pop-in shadow-1 rounded-xl border border-stone-200 bg-white p-3">
          <img
            src={setup.qr_code}
            alt="QR code for your authenticator app"
            className="size-44 max-w-none"
          />
        </div>
        <a
          href={setup.uri}
          className="text-small text-primary inline-flex items-center gap-1.5 font-semibold hover:underline sm:hidden"
        >
          <Smartphone className="size-4" aria-hidden />
          Open in authenticator app
        </a>
      </div>

      <ol className="flex flex-col gap-5">
        <Step number={1} title="Install an authenticator app">
          Google Authenticator, Microsoft Authenticator or Authy all work.
        </Step>
        <Step number={2} title="Scan the QR code">
          In the app, tap <strong>Add account</strong> and scan the code. Can't scan it? Type this
          key instead:
          <span className="mt-2 flex items-center gap-2">
            <code className="bg-surface-muted text-small rounded-md px-2.5 py-1.5 font-mono tracking-wider break-all">
              {setup.secret.match(/.{1,4}/g)?.join(" ")}
            </code>
            <Button variant="ghost" size="icon-sm" onClick={copyKey} aria-label="Copy setup key">
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            </Button>
          </span>
        </Step>
        <Step number={3} title="Enter the 6-digit code it shows">
          <form
            noValidate
            className="mt-3 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              verify(code);
            }}
          >
            <OtpInput
              label="Authenticator code"
              value={code}
              invalid={!!error}
              disabled={verifying}
              onChange={(value) => {
                setCode(value);
                setError("");
                if (value.length === 6) verify(value);
              }}
            />
            {error && (
              <p role="alert" className="text-small text-danger">
                {error}
              </p>
            )}
            <Button type="submit" className="self-start" loading={verifying}>
              {submitLabel}
            </Button>
          </form>
        </Step>
      </ol>
    </div>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="bg-primary-soft text-primary text-small flex size-7 shrink-0 items-center justify-center rounded-full font-semibold">
        {number}
      </span>
      <div className="text-small text-muted min-w-0 flex-1">
        <p className="text-body text-text font-semibold">{title}</p>
        <div>{children}</div>
      </div>
    </li>
  );
}
