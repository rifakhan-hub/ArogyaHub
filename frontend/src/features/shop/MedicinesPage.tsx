import { Pill, SearchX, X } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { ShopMedicine, Paginated } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { SearchBox } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatINR } from "@/lib/format";
import { RxBadge } from "./shared";
import { ShopShell } from "./ShopShell";

const PAGE_SIZE = 24;

export default function MedicinesPage() {
  const [params, setParams] = useSearchParams();
  const pharmacyId = params.get("pharmacy") ?? "";
  const pharmacyName = params.get("name") ?? "this pharmacy";
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(query, 300);

  const { data, error, reload } = useApi<Paginated<ShopMedicine>>("/medicines", {
    q,
    pharmacy_id: pharmacyId,
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <ShopShell title="Order medicines">
      <PageHeader
        title="Order medicines"
        description="Medicines from AarogyaHub partner pharmacies, delivered to your door. Prescription medicines need a doctor's prescription."
      />

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search medicine or salt"
        />
        {pharmacyId && (
          <button
            type="button"
            onClick={() => setParams({})}
            className="bg-primary-soft text-small text-primary inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium"
          >
            Only at {pharmacyName}
            <X className="size-3.5" aria-label="Show all pharmacies" />
          </button>
        )}
      </div>

      {error ? (
        <ErrorMessage error={error} onRetry={reload} />
      ) : !data ? (
        <ul aria-label="Loading medicines" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <li key={n} className="bg-surface-muted h-40 animate-pulse rounded-xl" />
          ))}
        </ul>
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title="No medicines found"
            body="Try another name or the salt, like “paracetamol”."
          />
        </Card>
      ) : (
        <>
          <ul aria-label="Medicines" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((m) => (
              <li key={m.id}>
                <MedicineCard medicine={m} />
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
        </>
      )}
    </ShopShell>
  );
}

function MedicineCard({ medicine }: { medicine: ShopMedicine }) {
  const inStock = medicine.pharmacy_count > 0;

  return (
    <Link
      to={`/medicines/${medicine.id}`}
      className="group border-border/80 bg-surface shadow-1 hover:border-primary flex h-full flex-col gap-3 rounded-xl border p-5 transition-all hover:-translate-y-0.5"
    >
      <div className="flex items-start gap-3">
        <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
          <Pill className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-body group-hover:text-primary font-semibold">{medicine.name}</h2>
          <p className="text-small text-muted">{medicine.composition}</p>
          <p className="text-caption text-subtle">
            {medicine.form} · {medicine.pack}
          </p>
        </div>
      </div>
      {medicine.prescription_required && <RxBadge />}
      <div className="mt-auto flex items-end justify-between gap-2">
        {inStock ? (
          <p>
            <span className="text-body-lg font-semibold">
              from {formatINR(medicine.lowest_price ?? medicine.mrp)}
            </span>
            {(medicine.lowest_price ?? medicine.mrp) < medicine.mrp && (
              <span className="text-small text-subtle ml-2 line-through">
                {formatINR(medicine.mrp)}
              </span>
            )}
          </p>
        ) : (
          <Badge tone="neutral">Not in stock nearby</Badge>
        )}
        {inStock && (
          <span className="text-caption text-muted">
            {medicine.pharmacy_count} {medicine.pharmacy_count === 1 ? "pharmacy" : "pharmacies"}
          </span>
        )}
      </div>
    </Link>
  );
}
