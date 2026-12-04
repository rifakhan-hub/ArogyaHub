import { Check } from "lucide-react";
import type { Order, OrderStatus, PartnerPharmacy, PaymentStatus } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";

export const ORDER_LABELS: Record<OrderStatus, string> = {
  placed: "Placed",
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  rejected: "Rejected",
};

const ORDER_TONES: Record<OrderStatus, "info" | "warning" | "success" | "danger" | "neutral"> = {
  placed: "warning",
  confirmed: "info",
  packed: "info",
  out_for_delivery: "info",
  delivered: "success",
  cancelled: "neutral",
  rejected: "danger",
};

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  pending: "Not paid yet",
  paid: "Paid",
  refund_due: "Refund due",
};

const STEPS: OrderStatus[] = ["placed", "confirmed", "packed", "out_for_delivery", "delivered"];

export function pharmacyHours(
  p: Pick<PartnerPharmacy, "open_24_hours" | "opens_at" | "closes_at">,
) {
  if (p.open_24_hours || !p.opens_at || !p.closes_at) return "Open 24 hours";
  return `${p.opens_at.slice(0, 5)} – ${p.closes_at.slice(0, 5)}`;
}

export function OrderBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONES[status]}>{ORDER_LABELS[status]}</Badge>;
}

export function PaymentBadge({ order }: { order: Order }) {
  const method = order.payment_method === "cod" ? "Cash on delivery" : "Online";
  return (
    <Badge tone={order.payment_status === "paid" ? "success" : "neutral"}>
      {method} · {PAYMENT_LABELS[order.payment_status]}
    </Badge>
  );
}

export function RxBadge() {
  return <Badge tone="warning">Prescription needed</Badge>;
}

export function OrderTimeline({ status }: { status: OrderStatus }) {
  if (status === "cancelled" || status === "rejected") return null;
  const reached = STEPS.indexOf(status);

  return (
    <ol aria-label="Order progress" className="flex flex-wrap items-center gap-2">
      {STEPS.map((step, i) => (
        <li key={step} className="flex items-center gap-2">
          <span
            className={cn(
              "text-caption flex items-center gap-1.5 rounded-full px-3 py-1 font-medium",
              i <= reached ? "bg-primary text-on-primary" : "bg-surface-muted text-muted",
            )}
            aria-current={i === reached ? "step" : undefined}
          >
            {i < reached && <Check className="size-3.5" aria-hidden />}
            {ORDER_LABELS[step]}
          </span>
          {i < STEPS.length - 1 && <span aria-hidden className="bg-border h-px w-4" />}
        </li>
      ))}
    </ol>
  );
}

export function OrderItems({ order }: { order: Order }) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-border flex flex-col divide-y">
        {order.items.map((item) => (
          <li key={item.medicine_id} className="flex items-start justify-between gap-4 py-2">
            <span>
              <span className="text-body block font-medium">{item.name}</span>
              <span className="text-small text-muted block">
                {item.pack} · {item.quantity} × {formatINR(item.price)}
              </span>
              {item.prescription_required && <RxBadge />}
            </span>
            <span className="text-body font-semibold">{formatINR(item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <Totals subtotal={order.subtotal} deliveryFee={order.delivery_fee} />
    </div>
  );
}

export function Totals({ subtotal, deliveryFee }: { subtotal: number; deliveryFee: number }) {
  return (
    <dl className="border-border text-small flex flex-col gap-1 border-t pt-3">
      <div className="flex justify-between">
        <dt className="text-muted">Items</dt>
        <dd>{formatINR(subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-muted">Delivery</dt>
        <dd>{deliveryFee ? formatINR(deliveryFee) : "Free"}</dd>
      </div>
      <div className="text-body flex justify-between font-semibold">
        <dt>Total</dt>
        <dd>{formatINR(subtotal + deliveryFee)}</dd>
      </div>
    </dl>
  );
}
