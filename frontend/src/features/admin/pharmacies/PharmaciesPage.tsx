import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { addPharmacy, reviewPharmacy } from "@/api/pharmacies";
import type { Paginated, PartnerPharmacy, PharmacyRegisterInput } from "@/api/types";
import { VerificationBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { SearchBox, Textarea } from "@/components/ui/Input";
import { DetailList, PanelBody, PanelFooter, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { type Column, Table } from "@/components/ui/Table";
import { Tabs } from "@/components/ui/Tabs";
import { refreshData, useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatDate } from "@/lib/dates";
import { formatINR } from "@/lib/format";
import { checkReason } from "@/lib/validators";
import { NewPharmacyForm } from "@/features/pharmacy/NewPharmacyForm";
import { pharmacyHours } from "@/features/shop/shared";

const PAGE_SIZE = 20;

const TABS = [
  { value: "pending", label: "Waiting for review" },
  { value: "verified", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "", label: "All" },
];

const COLUMNS: Column<PartnerPharmacy>[] = [
  {
    header: "Pharmacy",
    cell: (p) => (
      <span>
        <span className="block font-semibold">{p.name}</span>
        <span className="text-small text-muted block">{p.owner_name}</span>
      </span>
    ),
  },
  { header: "City", cell: (p) => `${p.city} ${p.pincode}` },
  {
    header: "Drug licence",
    cell: (p) => <span className="text-small font-mono">{p.drug_licence_number}</span>,
  },
  { header: "Signed up", cell: (p) => formatDate(p.created_at) },
  { header: "Status", cell: (p) => <VerificationBadge status={p.verification_status} /> },
];

export default function PharmaciesPage() {
  const [status, setStatus] = useState("pending");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PartnerPharmacy | null>(null);
  const [adding, setAdding] = useState(false);
  const q = useDebounced(query, 300);

  const { data, loading, error, reload } = useApi<Paginated<PartnerPharmacy>>("/admin/pharmacies", {
    status,
    q,
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-6">
      <title>Pharmacies · AarogyaHub Admin</title>
      <PageHeader
        title="Pharmacies"
        description="Check each pharmacy's drug licence, then approve it to sell medicines on AarogyaHub."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add pharmacy
          </Button>
        }
      />

      <Tabs
        label="Pharmacy status"
        tabs={TABS}
        value={status}
        onChange={(value) => {
          setStatus(value);
          setPage(1);
        }}
      />
      <SearchBox
        value={query}
        onChange={(value) => {
          setQuery(value);
          setPage(1);
        }}
        placeholder="Search name, city, pincode or licence"
      />

      <Card className="overflow-hidden">
        <Table
          caption="Pharmacies"
          columns={COLUMNS}
          rows={data?.items}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={setSelected}
          activeId={selected?.id}
        />
      </Card>

      {data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
      )}

      <PharmacyPanel pharmacy={selected} onClose={() => setSelected(null)} />
      <AddPharmacyPanel
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={() => {
          setAdding(false);
          setStatus("verified");
          setPage(1);
          reload();
        }}
      />
    </div>
  );
}

function AddPharmacyPanel({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  async function submit(input: PharmacyRegisterInput) {
    await addPharmacy(input);
    toast.success(`${input.pharmacy_name} is now a partner pharmacy.`);
    onAdded();
  }

  return (
    <SidePanel open={open} onClose={onClose} label="Add a partner pharmacy">
      <PanelHeader>
        <h2 className="text-h3 font-semibold">Add a partner pharmacy</h2>
        <p className="text-small text-muted mt-1">
          The pharmacy is approved straight away and shows on the map. Share the email and password
          with the owner so they can log in.
        </p>
      </PanelHeader>
      <PanelBody>
        {open && (
          <NewPharmacyForm
            idPrefix="admin-pharmacy"
            submitLabel="Add pharmacy"
            columns={1}
            onSubmit={submit}
          />
        )}
      </PanelBody>
    </SidePanel>
  );
}

function PharmacyPanel({
  pharmacy,
  onClose,
}: {
  pharmacy: PartnerPharmacy | null;
  onClose: () => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function close() {
    setRejecting(false);
    setReason("");
    setError("");
    onClose();
  }

  async function decide(action: "approve" | "reject") {
    if (!pharmacy) return;
    if (action === "reject") {
      const problem = checkReason(reason);
      if (problem) return setError(problem);
    }
    setSaving(true);
    try {
      await reviewPharmacy(pharmacy.id, action, action === "reject" ? reason.trim() : undefined);
      toast.success(
        action === "approve" ? `Approved ${pharmacy.name}` : `Rejected ${pharmacy.name}`,
      );
      refreshData();
      close();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SidePanel
      open={pharmacy !== null}
      onClose={close}
      label={pharmacy ? `Review ${pharmacy.name}` : "Review pharmacy"}
    >
      {pharmacy && (
        <>
          <PanelHeader>
            <div className="flex flex-col gap-1">
              <h2 className="text-h3 font-semibold">{pharmacy.name}</h2>
              <VerificationBadge status={pharmacy.verification_status} />
            </div>
          </PanelHeader>
          <PanelBody>
            <DetailList
              items={[
                ["Owner", pharmacy.owner_name],
                ["Email", pharmacy.email],
                ["Phone", pharmacy.phone],
                ["Drug licence", pharmacy.drug_licence_number],
                ["GSTIN", pharmacy.gstin ?? "—"],
                ["Address", `${pharmacy.address}, ${pharmacy.city} ${pharmacy.pincode}`],
                ["Hours", pharmacyHours(pharmacy)],
                ["Delivery fee", formatINR(pharmacy.delivery_fee)],
                ["Minimum order", formatINR(pharmacy.min_order)],
                ["Signed up", formatDate(pharmacy.created_at)],
              ]}
            />
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${pharmacy.latitude},${pharmacy.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="text-small text-primary font-semibold hover:underline"
            >
              Check the location on Google Maps
            </a>
            {pharmacy.rejection_reason && (
              <p className="bg-danger-soft text-small rounded-md p-3">
                Rejected: {pharmacy.rejection_reason}
              </p>
            )}
            {rejecting && (
              <Field
                label="Reason for rejecting"
                id="reason"
                hint="The pharmacy sees this reason."
                error={error}
              >
                <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            )}
          </PanelBody>
          {pharmacy.verification_status === "pending" && (
            <PanelFooter>
              {rejecting ? (
                <>
                  <Button variant="outline" onClick={() => setRejecting(false)}>
                    Back
                  </Button>
                  <Button variant="danger" loading={saving} onClick={() => decide("reject")}>
                    Confirm rejection
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="danger-outline" onClick={() => setRejecting(true)}>
                    Reject
                  </Button>
                  <Button loading={saving} onClick={() => decide("approve")}>
                    Approve
                  </Button>
                </>
              )}
            </PanelFooter>
          )}
        </>
      )}
    </SidePanel>
  );
}
