import { Boxes, Clock, LayoutDashboard, LogOut, Package, Store, XCircle } from "lucide-react";
import { Link, useOutletContext } from "react-router";
import type { PartnerPharmacy } from "@/api/types";
import { buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Logo } from "@/components/ui/Logo";
import { DetailList } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SidebarLayout } from "@/features/portal/SidebarLayout";
import { pharmacyHours } from "@/features/shop/shared";
import { useApi } from "@/hooks/useApi";
import { formatDate } from "@/lib/dates";

const LINKS = [
  { to: "/pharmacy", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/pharmacy/orders", label: "Orders", icon: Package },
  { to: "/pharmacy/stock", label: "Stock", icon: Boxes },
  { to: "/pharmacy/profile", label: "Profile", icon: Store },
];

export function usePharmacy() {
  return useOutletContext<{ pharmacy: PartnerPharmacy; reload: () => void }>();
}

export function PharmacyLayout() {
  const { data: pharmacy, error, reload } = useApi<PartnerPharmacy>("/pharmacy/me");

  if (error) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <ErrorMessage error={error} onRetry={reload} />
      </div>
    );
  }
  if (!pharmacy) return <Spinner fullScreen />;
  if (pharmacy.verification_status !== "verified") return <StatusScreen pharmacy={pharmacy} />;

  return <SidebarLayout title="Pharmacy portal" links={LINKS} context={{ pharmacy, reload }} />;
}

function StatusScreen({ pharmacy }: { pharmacy: PartnerPharmacy }) {
  const rejected = pharmacy.verification_status === "rejected";

  return (
    <div className="text-text min-h-dvh">
      <title>Pharmacy under review · AarogyaHub</title>
      <header className="border-border bg-surface border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-8">
          <Link to="/" aria-label="AarogyaHub home">
            <Logo onDark={false} subtitle="Pharmacy portal" />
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
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-12">
        <Card className="flex flex-col gap-4 p-8">
          <span
            className={
              rejected
                ? "bg-danger-soft text-danger flex size-12 items-center justify-center rounded-lg"
                : "bg-warning-soft text-warning flex size-12 items-center justify-center rounded-lg"
            }
          >
            {rejected ? (
              <XCircle className="size-6" aria-hidden />
            ) : (
              <Clock className="size-6" aria-hidden />
            )}
          </span>
          <h1 className="text-h2">
            {rejected ? "We couldn't approve your pharmacy" : "Your pharmacy is under review"}
          </h1>
          {rejected ? (
            <>
              <p className="text-body text-muted">Our team left this note:</p>
              <p className="bg-danger-soft text-body rounded-md p-4">{pharmacy.rejection_reason}</p>
              <p className="text-body text-muted">Contact support to fix your details.</p>
            </>
          ) : (
            <p className="text-body text-muted">
              You signed up on {formatDate(pharmacy.created_at)}. We're checking your drug licence.
              You can add stock and take orders once it's approved.
            </p>
          )}
        </Card>
        <Card className="p-6">
          <h2 className="text-h4 font-semibold">What you sent</h2>
          <div className="mt-4">
            <DetailList
              items={[
                ["Pharmacy", pharmacy.name],
                ["Drug licence", pharmacy.drug_licence_number],
                ["GSTIN", pharmacy.gstin ?? "—"],
                ["Address", `${pharmacy.address}, ${pharmacy.city} ${pharmacy.pincode}`],
                ["Hours", pharmacyHours(pharmacy)],
              ]}
            />
          </div>
        </Card>
      </main>
    </div>
  );
}
