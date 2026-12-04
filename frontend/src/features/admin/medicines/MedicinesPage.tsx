import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { addMedicine, updateMedicine } from "@/api/shop";
import type { ShopMedicine, Paginated } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SearchBox } from "@/components/ui/Input";
import { PanelBody, PanelFooter, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { type Column, Table } from "@/components/ui/Table";
import { MedicineFields, toMedicineInput, useMedicineForm } from "@/features/shop/MedicineForm";
import { RxBadge } from "@/features/shop/shared";
import { refreshData, useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatINR } from "@/lib/format";

const PAGE_SIZE = 20;

const COLUMNS: Column<ShopMedicine>[] = [
  {
    header: "Medicine",
    cell: (m) => (
      <span>
        <span className="block font-semibold">{m.name}</span>
        <span className="text-small text-muted block">{m.composition}</span>
      </span>
    ),
  },
  { header: "Pack", cell: (m) => `${m.form} · ${m.pack}` },
  { header: "MRP", cell: (m) => formatINR(m.mrp) },
  { header: "Prescription", cell: (m) => (m.prescription_required ? <RxBadge /> : "Not needed") },
  {
    header: "Shop",
    cell: (m) =>
      m.is_active ? <Badge tone="success">Shown</Badge> : <Badge tone="neutral">Hidden</Badge>,
  },
];

export default function MedicinesPage() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ShopMedicine | "new" | null>(null);
  const q = useDebounced(query, 300);
  const { data, loading, error, reload } = useApi<Paginated<ShopMedicine>>("/admin/medicines", {
    q,
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-6">
      <title>Medicines · AarogyaHub Admin</title>
      <PageHeader
        title="Medicines"
        description="The catalogue pharmacies sell from. Check the MRP printed on the pack."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden /> Add medicine
          </Button>
        }
      />
      <SearchBox
        value={query}
        onChange={(value) => {
          setQuery(value);
          setPage(1);
        }}
        placeholder="Search name, salt or maker"
      />
      <Card className="overflow-hidden">
        <Table
          caption="Medicines"
          columns={COLUMNS}
          rows={data?.items}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={setEditing}
          activeId={editing && editing !== "new" ? editing.id : null}
        />
      </Card>
      {data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
      )}

      <SidePanel
        open={editing !== null}
        onClose={() => setEditing(null)}
        label={editing === "new" ? "Add medicine" : "Edit medicine"}
      >
        {editing && (
          <MedicineEditor
            key={editing === "new" ? "new" : editing.id}
            medicine={editing === "new" ? null : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </SidePanel>
    </div>
  );
}

function MedicineEditor({
  medicine,
  onClose,
}: {
  medicine: ShopMedicine | null;
  onClose: () => void;
}) {
  const { form, setForm, errors, check } = useMedicineForm(medicine);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!check()) return;
    setSaving(true);
    try {
      const input = toMedicineInput(form);
      const saved = medicine ? await updateMedicine(medicine.id, input) : await addMedicine(input);
      toast.success(medicine ? `Saved ${saved.name}` : `Added ${saved.name}`);
      refreshData();
      onClose();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PanelHeader>
        <h2 className="text-h3 font-semibold">{medicine ? medicine.name : "Add medicine"}</h2>
      </PanelHeader>
      <PanelBody>
        <MedicineFields form={form} errors={errors} onChange={setForm} showActive />
      </PanelBody>
      <PanelFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button loading={saving} onClick={save}>
          {medicine ? "Save" : "Add medicine"}
        </Button>
      </PanelFooter>
    </>
  );
}
