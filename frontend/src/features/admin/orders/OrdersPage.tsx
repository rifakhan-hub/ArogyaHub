import { useState } from "react";
import type { Order, Paginated } from "@/api/types";
import { Card } from "@/components/ui/Card";
import { SearchBox, Select } from "@/components/ui/Input";
import { DetailList, PanelBody, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { type Column, Table } from "@/components/ui/Table";
import { ORDER_LABELS, OrderBadge, OrderItems, PaymentBadge } from "@/features/shop/shared";
import { useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatDateTime } from "@/lib/dates";
import { formatINR } from "@/lib/format";

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  ...Object.entries(ORDER_LABELS).map(([value, label]) => ({ value, label })),
];

const COLUMNS: Column<Order>[] = [
  { header: "Order", cell: (o) => <span className="font-semibold">#{o.id}</span> },
  { header: "Patient", cell: (o) => o.patient_name },
  { header: "Pharmacy", cell: (o) => o.pharmacy_name },
  { header: "Placed", cell: (o) => formatDateTime(o.created_at) },
  { header: "Total", cell: (o) => formatINR(o.total) },
  { header: "Payment", cell: (o) => <PaymentBadge order={o} /> },
  { header: "Status", cell: (o) => <OrderBadge status={o.status} /> },
];

export default function OrdersPage() {
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Order | null>(null);
  const q = useDebounced(query, 300);
  const { data, loading, error, reload } = useApi<Paginated<Order>>("/admin/orders", {
    status,
    q,
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-6">
      <title>Orders · AarogyaHub Admin</title>
      <PageHeader
        title="Medicine orders"
        description="Every order placed with a partner pharmacy."
      />
      <div className="flex flex-wrap gap-3">
        <SearchBox
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search patient, pharmacy or city"
        />
        <Select
          aria-label="Status"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          className="w-48"
        />
      </div>
      <Card className="overflow-hidden">
        <Table
          caption="Orders"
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

      <SidePanel
        open={selected !== null}
        onClose={() => setSelected(null)}
        label={selected ? `Order #${selected.id}` : "Order"}
      >
        {selected && (
          <>
            <PanelHeader>
              <div className="flex flex-col gap-1">
                <h2 className="text-h3 font-semibold">Order #{selected.id}</h2>
                <OrderBadge status={selected.status} />
              </div>
            </PanelHeader>
            <PanelBody>
              <DetailList
                items={[
                  ["Patient", selected.patient_name],
                  ["Pharmacy", `${selected.pharmacy_name} · ${selected.pharmacy_phone}`],
                  ["Placed", formatDateTime(selected.created_at)],
                  [
                    "Deliver to",
                    `${selected.delivery_name}, ${selected.delivery_phone}, ${selected.delivery_address}, ${selected.delivery_city} ${selected.delivery_pincode}`,
                  ],
                  ["Payment", <PaymentBadge key="payment" order={selected} />],
                  ["Rejected because", selected.reject_reason ?? "—"],
                ]}
              />
              <OrderItems order={selected} />
            </PanelBody>
          </>
        )}
      </SidePanel>
    </div>
  );
}
