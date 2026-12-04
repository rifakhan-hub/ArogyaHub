import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { addStock, removeStock, suggestMedicine, updateStock } from "@/api/pharmacies";
import type { ShopMedicine, Paginated, StockItem } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input, SearchBox } from "@/components/ui/Input";
import { PanelBody, PanelFooter, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { type Column, Table } from "@/components/ui/Table";
import { MedicineFields, toMedicineInput, useMedicineForm } from "@/features/shop/MedicineForm";
import { RxBadge } from "@/features/shop/shared";
import { refreshData, useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatINR } from "@/lib/format";

const COLUMNS: Column<StockItem>[] = [
  {
    header: "Medicine",
    cell: (s) => (
      <span>
        <span className="block font-semibold">{s.medicine.name}</span>
        <span className="text-small text-muted block">
          {s.medicine.composition} · {s.medicine.pack}
        </span>
      </span>
    ),
  },
  { header: "MRP", cell: (s) => formatINR(s.medicine.mrp) },
  { header: "Your price", cell: (s) => formatINR(s.price) },
  {
    header: "In stock",
    cell: (s) =>
      s.quantity === 0 ? (
        <Badge tone="danger">Out of stock</Badge>
      ) : s.quantity < 10 ? (
        <Badge tone="warning">{s.quantity} left</Badge>
      ) : (
        s.quantity
      ),
  },
];

type Editing = { stock: StockItem | null; medicine: ShopMedicine } | null;

export default function StockPage() {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [adding, setAdding] = useState(false);
  const q = useDebounced(query, 300);
  const { data, loading, error, reload } = useApi<StockItem[]>("/pharmacy/me/stock", { q });

  return (
    <div className="flex flex-col gap-6">
      <title>Stock · AarogyaHub Pharmacy</title>
      <PageHeader
        title="Stock"
        description="Medicines you sell, your price and how many you have. Patients only see medicines that are in stock."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add medicine
          </Button>
        }
      />
      <SearchBox value={query} onChange={setQuery} placeholder="Search your stock" />
      <Card className="overflow-hidden">
        <Table
          caption="Stock"
          columns={COLUMNS}
          rows={data}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(stock) => setEditing({ stock, medicine: stock.medicine })}
          activeId={editing?.stock?.id}
        />
      </Card>

      <AddPanel
        open={adding}
        onClose={() => setAdding(false)}
        onPick={(medicine) => {
          setAdding(false);
          const existing = data?.find((s) => s.medicine.id === medicine.id) ?? null;
          setEditing({ stock: existing, medicine });
        }}
      />
      <StockPanel editing={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function AddPanel({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (medicine: ShopMedicine) => void;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const medicineForm = useMedicineForm();
  const q = useDebounced(query, 300);
  const found = useApi<Paginated<ShopMedicine>>(open ? "/medicines" : null, { q, page_size: 20 });

  function close() {
    setCreating(false);
    setQuery("");
    onClose();
  }

  async function create() {
    if (!medicineForm.check()) return;
    setSaving(true);
    try {
      const medicine = await suggestMedicine(toMedicineInput(medicineForm.form));
      toast.success(`Added ${medicine.name} to the catalogue`);
      setCreating(false);
      onPick(medicine);
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SidePanel open={open} onClose={close} label="Add medicine">
      <PanelHeader>
        <h2 className="text-h3 font-semibold">Add medicine</h2>
      </PanelHeader>
      <PanelBody>
        {creating ? (
          <MedicineFields
            form={medicineForm.form}
            errors={medicineForm.errors}
            onChange={medicineForm.setForm}
          />
        ) : (
          <>
            <SearchBox value={query} onChange={setQuery} placeholder="Search the catalogue" />
            <ul aria-label="Catalogue" className="flex flex-col gap-2">
              {found.data?.items.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onPick(m)}
                    className="border-border hover:border-primary w-full rounded-lg border p-3 text-left"
                  >
                    <span className="text-body block font-semibold">{m.name}</span>
                    <span className="text-small text-muted block">
                      {m.composition} · {m.pack} · MRP {formatINR(m.mrp)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="link" className="self-start" onClick={() => setCreating(true)}>
              Can't find it? Add a new medicine
            </Button>
          </>
        )}
      </PanelBody>
      {creating && (
        <PanelFooter>
          <Button variant="outline" onClick={() => setCreating(false)}>
            Back
          </Button>
          <Button loading={saving} onClick={create}>
            Add to catalogue
          </Button>
        </PanelFooter>
      )}
    </SidePanel>
  );
}

function StockPanel({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  return (
    <SidePanel open={editing !== null} onClose={onClose} label="Stock details">
      {editing && <StockForm key={editing.medicine.id} editing={editing} onClose={onClose} />}
    </SidePanel>
  );
}

function StockForm({ editing, onClose }: { editing: NonNullable<Editing>; onClose: () => void }) {
  const { stock, medicine } = editing;
  const [price, setPrice] = useState(stock ? String(stock.price) : String(medicine.mrp));
  const [quantity, setQuantity] = useState(stock ? String(stock.quantity) : "");
  const [errors, setErrors] = useState<{ price?: string; quantity?: string }>({});
  const [saving, setSaving] = useState(false);

  async function run(action: () => Promise<unknown>, message: string) {
    setSaving(true);
    try {
      await action();
      toast.success(message);
      refreshData();
      onClose();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  function save() {
    const found: typeof errors = {};
    const p = Number(price);
    const n = Number(quantity);
    if (!(p >= 1)) found.price = "Enter a price in rupees";
    else if (p > medicine.mrp)
      found.price = `The price can't be more than the MRP of ${formatINR(medicine.mrp)}`;
    if (quantity === "" || !Number.isInteger(n) || n < 0)
      found.quantity = "Enter how many you have";
    setErrors(found);
    if (Object.keys(found).length) return;
    run(
      () => (stock ? updateStock(stock.id, p, n) : addStock(medicine.id, p, n)),
      stock ? `Updated ${medicine.name}` : `Added ${medicine.name} to your stock`,
    );
  }

  return (
    <>
      <PanelHeader>
        <h2 className="text-h3 font-semibold">{medicine.name}</h2>
        <p className="text-small text-muted">
          {medicine.composition} · {medicine.pack} · MRP {formatINR(medicine.mrp)}
        </p>
        {medicine.prescription_required && <RxBadge />}
      </PanelHeader>
      <PanelBody>
        <Field label="Your price (₹)" id="stock-price" error={errors.price}>
          <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="How many you have" id="stock-quantity" error={errors.quantity}>
          <Input
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            inputMode="numeric"
          />
        </Field>
      </PanelBody>
      <PanelFooter>
        {stock && (
          <Button
            variant="danger-ghost"
            className="mr-auto"
            onClick={() => run(() => removeStock(stock.id), `Removed ${medicine.name}`)}
          >
            Remove
          </Button>
        )}
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button loading={saving} onClick={save}>
          {stock ? "Save" : "Add to stock"}
        </Button>
      </PanelFooter>
    </>
  );
}
