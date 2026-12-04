import { Package } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { Order, Paginated } from "@/api/types";
import { buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Spinner } from "@/components/ui/Spinner";
import { OrderBadge, PaymentBadge } from "@/features/shop/shared";
import { useApi } from "@/hooks/useApi";
import { formatDateTime } from "@/lib/dates";
import { formatINR } from "@/lib/format";

const PAGE_SIZE = 20;

export default function OrdersPage() {
  const [page, setPage] = useState(1);
  const { data, error, reload } = useApi<Paginated<Order>>("/orders/me", {
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-6">
      <title>My orders · AarogyaHub</title>
      <PageHeader
        title="My orders"
        description="Medicines you ordered from partner pharmacies."
        actions={
          <Link to="/medicines" className={buttonClass("primary")}>
            Order medicines
          </Link>
        }
      />

      {error ? (
        <ErrorMessage error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Package}
            title="No orders yet"
            body="Your medicine orders will show up here."
          />
        </Card>
      ) : (
        <>
          <ul aria-label="Orders" className="flex flex-col gap-3">
            {data.items.map((order) => (
              <li key={order.id}>
                <Link
                  to={`/patient/orders/${order.id}`}
                  className="border-border/80 bg-surface shadow-1 hover:border-primary flex flex-wrap items-center gap-4 rounded-xl border p-4 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold">
                      Order #{order.id} · {order.pharmacy_name}
                    </p>
                    <p className="text-small text-muted">
                      {formatDateTime(order.created_at)} · {order.items.length}{" "}
                      {order.items.length === 1 ? "item" : "items"}
                    </p>
                  </div>
                  <PaymentBadge order={order} />
                  <OrderBadge status={order.status} />
                  <span className="text-body w-20 text-right font-semibold">
                    {formatINR(order.total)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
