import { Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { formatINR } from "@/lib/format";
import { cartSubtotal, clearCart, setQuantity, useCart } from "./cart";
import { RxBadge, Totals } from "./shared";
import { ShopShell } from "./ShopShell";

export default function CartPage() {
  const cart = useCart();
  const { user } = useAuth();
  const subtotal = cartSubtotal(cart);
  const short = cart ? cart.minOrder - subtotal : 0;

  return (
    <ShopShell title="Your cart">
      <PageHeader title="Your cart" description={cart ? `From ${cart.pharmacyName}` : undefined} />

      {!cart ? (
        <Card>
          <EmptyState
            icon={ShoppingCart}
            title="Your cart is empty"
            body="Find a medicine and add it from a pharmacy near you."
            action={
              <Link to="/medicines" className={buttonClass("primary")}>
                Browse medicines
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
          <Card className="p-2">
            <ul aria-label="Cart items" className="divide-border flex flex-col divide-y">
              {cart.items.map((item) => (
                <li key={item.medicineId} className="flex flex-wrap items-center gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold">{item.name}</p>
                    <p className="text-small text-muted">
                      {item.pack} · {formatINR(item.price)} each
                    </p>
                    {item.prescriptionRequired && <RxBadge />}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={`One less ${item.name}`}
                      onClick={() => setQuantity(item.medicineId, item.quantity - 1)}
                    >
                      <Minus aria-hidden />
                    </Button>
                    <span className="text-body w-8 text-center font-semibold" aria-label="Quantity">
                      {item.quantity}
                    </span>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={`One more ${item.name}`}
                      disabled={item.quantity >= item.stock}
                      onClick={() => setQuantity(item.medicineId, item.quantity + 1)}
                    >
                      <Plus aria-hidden />
                    </Button>
                  </div>
                  <p className="text-body w-20 text-right font-semibold">
                    {formatINR(item.price * item.quantity)}
                  </p>
                  <Button
                    variant="danger-ghost"
                    size="icon-sm"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => setQuantity(item.medicineId, 0)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <h2 className="text-h4 font-semibold">Order summary</h2>
            <Totals subtotal={subtotal} deliveryFee={cart.deliveryFee} />
            {short > 0 && (
              <p className="bg-warning-soft text-small rounded-lg p-3">
                {cart.pharmacyName} needs an order of at least {formatINR(cart.minOrder)}. Add{" "}
                {formatINR(short)} more.
              </p>
            )}
            {short > 0 ? (
              <Button disabled>Checkout</Button>
            ) : (
              <Link to="/patient/checkout" className={buttonClass("primary")}>
                {user ? "Checkout" : "Log in to checkout"}
              </Link>
            )}
            <Button variant="ghost" onClick={clearCart}>
              Empty cart
            </Button>
          </Card>
        </div>
      )}
    </ShopShell>
  );
}
