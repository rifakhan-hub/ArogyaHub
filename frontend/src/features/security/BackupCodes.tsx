import { Check, Copy, Download, KeyRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";

export function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Backup codes copied");
    setTimeout(() => setCopied(false), 2000);
  }

  function download() {
    const file = new Blob([`AarogyaHub backup codes\n\n${text}\n`], { type: "text/plain" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "aarogyahub-backup-codes.txt";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <section
      aria-labelledby="backup-codes-heading"
      className="border-warning/40 bg-warning-soft/40 animate-pop-in rounded-xl border p-5"
    >
      <h3 id="backup-codes-heading" className="text-body flex items-center gap-2 font-semibold">
        <KeyRound className="text-warning size-5" aria-hidden />
        Save your backup codes
      </h3>
      <p className="text-small text-muted mt-1">
        If you lose your phone, each code lets you log in once. Keep them somewhere safe. We won't
        show them again.
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-2">
        {codes.map((code) => (
          <li
            key={code}
            className="bg-surface border-border text-body rounded-md border px-3 py-2 text-center font-mono tracking-widest"
          >
            {code}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "Copied" : "Copy codes"}
        </Button>
        <Button variant="outline" size="sm" onClick={download}>
          <Download aria-hidden />
          Download
        </Button>
      </div>
    </section>
  );
}
