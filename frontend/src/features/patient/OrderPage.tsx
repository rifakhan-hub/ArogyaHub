import { ArrowLeft, Phone } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { cancelOrder } from "@/api/shop";
import type { Order } from "@/api/types";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { DetailList } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { payOnline } from "@/features/shop/razorpay";
import { OrderBadge, OrderItems, OrderTimeline, PaymentBadge } from "@/features/shop/shared";
import { refreshData, useApi } from "@/hooks/useApi";
import { formatDateTime } from "@/lib/dates";

export default function OrderPage() {
  const { id } = useParams();
  const { data: order, error, reload } = useApi<Order>(`/orders/${id}`);
  const [busy, setBusy] = useState(false);

  if (error) return <ErrorMessage error={error} onRetry={reload} />;
  if (!order) return <Spinner />;

  const canCancel = order.status === "placed" || order.status === "confirmed";
  const canPay =
    order.payment_method === "razorpay" &&
    order.payment_status === "pending" &&
    order.status === "placed";

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      refreshData();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!order) return;
    setBusy(true);
    try {
      if (await payOnline(order.id)) {
        toast.success("Payment received");
        refreshData();
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <title>{`Order #${order.id} · AarogyaHub`}</title>
      <Link to="/patient/orders" className={buttonClass("ghost", "sm") + " self-start"}>
        <ArrowLeft aria-hidden /> All orders
      </Link>
      <PageHeader
        title={`Order #${order.id}`}
        description={`From ${order.pharmacy_name} · placed ${formatDateTime(order.created_at)}`}
        extra={<OrderBadge status={order.status} />}
        actions={
          <>
            {canPay && (
              <Button onClick={pay} loading={busy}>
                Pay now
              </Button>
            )}
            {canCancel && (
              <Button
                variant="danger-outline"
                loading={busy}
                onClick={() => run(() => cancelOrder(order.id), "Order cancelled")}
              >
                Cancel order
              </Button>
            )}
          </>
        }
      />

      <OrderTimeline status={order.status} />
      {order.status === "rejected" && (
        <p className="bg-danger-soft text-body rounded-lg p-4">
          The pharmacy couldn't take this order: {order.reject_reason}
        </p>
      )}
      {order.payment_status === "refund_due" && (
        <p className="bg-warning-soft text-small rounded-lg p-3">
          You paid online for this order. Your refund will go back to the same account.
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <Card className="p-6">
          <h2 className="text-h4 mb-3 font-semibold">Items</h2>
          <OrderItems order={order} />
        </Card>
        <Card className="flex flex-col gap-4 p-6">
          <h2 className="text-h4 font-semibold">Delivery</h2>
          <DetailList
            items={[
              ["To", order.delivery_name],
              ["Phone", order.delivery_phone],
              [
                "Address",
                `${order.delivery_address}, ${order.delivery_city} ${order.delivery_pincode}`,
              ],
              ["Payment", <PaymentBadge key="payment" order={order} />],
              ["Prescription", order.prescription?.label ?? "Not needed"],
            ]}
          />
          <a
            href={`tel:${order.pharmacy_phone}`}
            className={buttonClass("outline", "sm") + " self-start"}
          >
            <Phone aria-hidden /> Call the pharmacy
          </a>
        </Card>
      </div>
    </div>
  );
}
