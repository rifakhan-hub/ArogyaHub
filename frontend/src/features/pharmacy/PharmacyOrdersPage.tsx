import { Package } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { openFile } from "@/api/files";
import { changeOrderStatus } from "@/api/pharmacies";
import type { Order, OrderAction, Paginated } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Field } from "@/components/ui/Field";
import { Textarea } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Spinner } from "@/components/ui/Spinner";
import { Tabs } from "@/components/ui/Tabs";
import { OrderBadge, OrderItems, PaymentBadge } from "@/features/shop/shared";
import { refreshData, useApi } from "@/hooks/useApi";
import { formatDateTime } from "@/lib/dates";

const PAGE_SIZE = 20;

const TABS = [
  { value: "new", label: "New" },
  { value: "active", label: "Being prepared" },
  { value: "done", label: "Done" },
];

const NEXT: Partial<Record<Order["status"], { action: OrderAction; label: string }>> = {
  placed: { action: "confirm", label: "Confirm order" },
  confirmed: { action: "pack", label: "Mark packed" },
  packed: { action: "dispatch", label: "Out for delivery" },
  out_for_delivery: { action: "deliver", label: "Mark delivered" },
};

export default function PharmacyOrdersPage() {
  const [params, setParams] = useSearchParams();
  const group = params.get("group") ?? "new";
  const [page, setPage] = useState(1);
  const { data, error, reload } = useApi<Paginated<Order>>("/pharmacy/me/orders", {
    group,
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-6">
      <title>Orders · AarogyaHub Pharmacy</title>
      <PageHeader
        title="Orders"
        description="Confirm new orders, then move them along until they're delivered."
      />
      <Tabs
        label="Order group"
        tabs={TABS}
        value={group}
        onChange={(value) => {
          setParams({ group: value });
          setPage(1);
        }}
      />

      {error ? (
        <ErrorMessage error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState icon={Package} title="No orders here" />
        </Card>
      ) : (
        <>
          <ul aria-label="Orders" className="flex flex-col gap-4">
            {data.items.map((order) => (
              <li key={order.id}>
                <OrderCard order={order} />
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}

function OrderCard({ order }: { order: Order }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const next = NEXT[order.status];
  const waitingForPayment =
    order.status === "placed" &&
    order.payment_method === "razorpay" &&
    order.payment_status !== "paid";

  async function move(action: OrderAction) {
    if (action === "reject" && reason.trim().length < 5) {
      return setError("Tell the patient why, in at least 5 characters.");
    }
    setBusy(true);
    try {
      await changeOrderStatus(order.id, action, action === "reject" ? reason.trim() : undefined);
      toast.success(`Order #${order.id} updated`);
      refreshData();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-body-lg flex-1 font-semibold">
          Order #{order.id} · {order.patient_name}
        </h2>
        <PaymentBadge order={order} />
        <OrderBadge status={order.status} />
      </div>
      <p className="text-small text-muted">
        {formatDateTime(order.created_at)} · Deliver to {order.delivery_name},{" "}
        {order.delivery_phone}, {order.delivery_address}, {order.delivery_city}{" "}
        {order.delivery_pincode}
      </p>

      <OrderItems order={order} />

      {order.prescription && (
        <div className="bg-surface-muted flex flex-wrap items-center gap-3 rounded-lg p-3">
          <div className="min-w-0 flex-1">
            <p className="text-small font-semibold">
              Prescription:{" "}
              {order.prescription.kind === "consultation"
                ? `AarogyaHub consultation with ${order.prescription.label}`
                : order.prescription.label}
            </p>
            {order.prescription.medicines.length > 0 && (
              <p className="text-small text-muted">{order.prescription.medicines.join(", ")}</p>
            )}
          </div>
          {order.prescription.kind === "report" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openFile(`/pharmacy/me/orders/${order.id}/prescription`)}
            >
              Open prescription
            </Button>
          )}
        </div>
      )}
      {order.reject_reason && (
        <p className="bg-danger-soft text-small rounded-md p-3">{order.reject_reason}</p>
      )}

      {rejecting && (
        <Field
          label="Reason for rejecting"
          id={`reason-${order.id}`}
          hint="The patient sees this."
          error={error}
        >
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}

      {next && (
        <div className="flex flex-wrap justify-end gap-2">
          {order.status === "placed" &&
            (rejecting ? (
              <>
                <Button variant="outline" onClick={() => setRejecting(false)}>
                  Back
                </Button>
                <Button variant="danger" loading={busy} onClick={() => move("reject")}>
                  Confirm rejection
                </Button>
              </>
            ) : (
              <Button variant="danger-outline" onClick={() => setRejecting(true)}>
                Reject
              </Button>
            ))}
          {!rejecting && (
            <Button loading={busy} disabled={waitingForPayment} onClick={() => move(next.action)}>
              {waitingForPayment ? "Waiting for payment" : next.label}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
