import { Link } from "react-router";
import type { Order, Paginated, StockItem } from "@/api/types";
import { buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { useApi } from "@/hooks/useApi";
import { usePharmacy } from "./PharmacyLayout";

export default function PharmacyHomePage() {
  const { pharmacy } = usePharmacy();
  const newOrders = useApi<Paginated<Order>>("/pharmacy/me/orders", { group: "new", page_size: 1 });
  const activeOrders = useApi<Paginated<Order>>("/pharmacy/me/orders", {
    group: "active",
    page_size: 1,
  });
  const lowStock = useApi<StockItem[]>("/pharmacy/me/stock", { low: "true" });

  const stats = [
    { label: "New orders", value: newOrders.data?.total, to: "/pharmacy/orders" },
    {
      label: "Being prepared",
      value: activeOrders.data?.total,
      to: "/pharmacy/orders?group=active",
    },
    { label: "Low on stock", value: lowStock.data?.length, to: "/pharmacy/stock" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <title>Pharmacy · AarogyaHub</title>
      <PageHeader
        title={pharmacy.name}
        description="New orders, deliveries and stock at a glance."
      />

      <ul className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <li key={s.label}>
            <Link to={s.to} className="block">
              <Card className="hover:border-primary flex flex-col gap-1 p-5 transition-colors">
                <span className="text-small text-muted">{s.label}</span>
                <span className="text-h2 font-semibold">{s.value ?? "…"}</span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>

      {lowStock.data && lowStock.data.length > 0 && (
        <Card className="p-6">
          <h2 className="text-h4 font-semibold">Running low</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {lowStock.data.map((s) => (
              <li key={s.id} className="text-body flex justify-between">
                <span>{s.medicine.name}</span>
                <span className="text-muted">{s.quantity} left</span>
              </li>
            ))}
          </ul>
          <Link to="/pharmacy/stock" className={buttonClass("outline", "sm") + " mt-4"}>
            Update stock
          </Link>
        </Card>
      )}
    </div>
  );
}
