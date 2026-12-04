import { Check, ShieldCheck, Stethoscope, Store, UserRound } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { register } from "@/api/auth";
import type { ApiError } from "@/api/client";
import { registerPharmacy } from "@/api/pharmacies";
import type { PharmacyRegisterInput } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NewPharmacyForm } from "@/features/pharmacy/NewPharmacyForm";
import { cn } from "@/lib/cn";
import {
  type AccountErrors,
  AccountFields,
  EMPTY_ACCOUNT,
  toAccountInput,
  validateAccount,
} from "./accountFields";
import { DoctorSignUp } from "./DoctorSignUp";
import { CardHeading, Done, ServerError } from "./parts";

const ROLES = [
  {
    id: "patient",
    label: "Patient",
    heading: "I'm a patient",
    body: "Book verified doctors and keep your reports in one place.",
    icon: UserRound,
  },
  {
    id: "doctor",
    label: "Doctor",
    heading: "I'm a doctor",
    body: "Verify your email, add your practice and secure your account. An admin checks your licence before patients can book you.",
    icon: Stethoscope,
  },
  {
    id: "pharmacy",
    label: "Pharmacy",
    heading: "I'm a pharmacy",
    body: "Sell medicines to patients near you. An admin checks your drug licence first.",
    icon: Store,
  },
] as const;

const TAGLINES = {
  patient: "See a doctor online",
  doctor: "Consult patients online",
  pharmacy: "Deliver medicines nearby",
};

export default function RegisterPage() {
  const [params, setParams] = useSearchParams();
  const role = ROLES.find((r) => r.id === params.get("role")) ?? ROLES[0];
  const Icon = role.icon;

  return (
    <div className="text-text min-h-dvh">
      <title>Create an account · AarogyaHub</title>
      <header className="border-border bg-surface/80 sticky top-0 z-10 border-b backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link to="/" aria-label="AarogyaHub home">
            <Logo onDark={false} subtitle="Online doctor consultations" />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="from-primary-soft/50 bg-linear-to-b to-transparent to-60%">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:px-8 lg:grid-cols-[19rem_1fr] lg:py-14">
          <aside className="animate-page flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
            <div>
              <h1 className="text-h1 max-sm:text-h2">Create your account</h1>
              <p className="text-body text-muted mt-2">
                Already have one?{" "}
                <Link to="/login" className="text-primary font-semibold hover:underline">
                  Log in
                </Link>
              </p>
            </div>

            <div
              role="group"
              aria-label="Account type"
              className="grid grid-cols-3 gap-2 lg:grid-cols-1 lg:gap-3"
            >
              {ROLES.map((option) => {
                const active = option.id === role.id;
                const OptionIcon = option.icon;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setParams({ role: option.id }, { replace: true })}
                    className={cn(
                      "group bg-surface relative flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition-all duration-200 lg:flex-row lg:gap-3 lg:p-4 lg:text-left",
                      active
                        ? "border-primary shadow-glow ring-primary/20 ring-4"
                        : "border-border hover:border-primary/50 hover:-translate-y-0.5",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors",
                        active ? "bg-primary text-on-primary" : "bg-primary-soft text-primary",
                      )}
                    >
                      <OptionIcon className="size-5" aria-hidden />
                    </span>
                    <span className="flex flex-col">
                      <span className="text-body font-semibold">{option.label}</span>
                      <span className="text-caption text-muted max-lg:hidden">
                        {TAGLINES[option.id]}
                      </span>
                    </span>
                    {active && (
                      <Check
                        className="text-primary absolute top-2 right-2 size-4 lg:static lg:ml-auto"
                        aria-hidden
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <p className="text-small text-muted flex items-start gap-2 max-lg:hidden">
              <ShieldCheck className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
              Your details are encrypted and never shared without your consent.
            </p>
          </aside>

          <Card className="p-6 sm:p-8">
            <section key={role.id} aria-labelledby={`${role.id}-heading`} className="animate-page">
              <CardHeading
                id={`${role.id}-heading`}
                icon={<Icon className="size-6" strokeWidth={1.75} aria-hidden />}
                title={role.heading}
                body={role.body}
              />
              {role.id === "patient" && <PatientForm />}
              {role.id === "doctor" && <DoctorSignUp />}
              {role.id === "pharmacy" && <PharmacySignUp />}
            </section>
          </Card>
        </div>
      </main>
    </div>
  );
}

function PatientForm() {
  const [account, setAccount] = useState(EMPTY_ACCOUNT);
  const [errors, setErrors] = useState<AccountErrors>({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateAccount(account);
    setErrors(found);
    setServerError("");
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await register(toAccountInput(account));
      setDone(true);
    } catch (err) {
      const error = err as ApiError;
      if (error.code === "EMAIL_TAKEN") setErrors({ email: error.message });
      else if (error.code === "PHONE_TAKEN") setErrors({ phone: error.message });
      else setServerError(error.message);
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <Done
        title="Account created"
        body={`Welcome to AarogyaHub, ${account.name.trim()}. Your patient account is ready.`}
        email={account.email.trim()}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-5">
      <ServerError message={serverError} />
      <AccountFields idPrefix="patient" form={account} errors={errors} onChange={setAccount} />
      <Button type="submit" size="lg" className="w-full" loading={saving}>
        Create account
      </Button>
    </form>
  );
}

function PharmacySignUp() {
  const [done, setDone] = useState<{ name: string; email: string } | null>(null);

  async function submit(input: PharmacyRegisterInput) {
    await registerPharmacy(input);
    setDone({ name: input.pharmacy_name, email: input.email });
  }

  if (done) {
    return (
      <Done
        title="Pharmacy sent for review"
        body={`Thank you. We'll check the drug licence for ${done.name} and let you start selling once it's approved.`}
        email={done.email}
      />
    );
  }

  return (
    <div className="mt-6">
      <NewPharmacyForm idPrefix="pharmacy" submitLabel="Register pharmacy" onSubmit={submit} />
    </div>
  );
}
