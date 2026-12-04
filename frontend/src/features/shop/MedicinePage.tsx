import { ArrowLeft, LocateFixed, ShoppingCart, Store } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import type { MedicineDetail, Offer } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { useApi } from "@/hooks/useApi";
import { formatINR } from "@/lib/format";
import { addToCart, isFromAnotherPharmacy, useCart } from "./cart";
import { RxBadge } from "./shared";
import { ShopShell } from "./ShopShell";

export default function MedicinePage() {
  const { id } = useParams();
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const {
    data: medicine,
    error,
    reload,
  } = useApi<MedicineDetail>(`/medicines/${id}`, {
    lat: here?.lat,
    lng: here?.lng,
  });
  const cart = useCart();
  const [switching, setSwitching] = useState<Offer | null>(null);

  function locate() {
    navigator.geolocation?.getCurrentPosition(
      (p) =>
        setHere({
          lat: Number(p.coords.latitude.toFixed(3)),
          lng: Number(p.coords.longitude.toFixed(3)),
        }),
      () => toast.error("We couldn't get your location."),
    );
  }

  function add(offer: Offer) {
    if (!medicine) return;
    if (isFromAnotherPharmacy(offer)) return setSwitching(offer);
    addToCart(medicine, offer);
    toast.success(`Added ${medicine.name} to your cart`);
  }

  if (error) {
    return (
      <ShopShell title="Medicine">
        <ErrorMessage error={error} onRetry={reload} />
      </ShopShell>
    );
  }
  if (!medicine) return <Spinner fullScreen />;

  return (
    <ShopShell title={medicine.name}>
      <Link to="/medicines" className={buttonClass("ghost", "sm") + " self-start"}>
        <ArrowLeft aria-hidden /> All medicines
      </Link>

      <Card className="flex flex-col gap-3 p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-h2">{medicine.name}</h1>
          {medicine.prescription_required && <RxBadge />}
        </div>
        <p className="text-body-lg text-muted">{medicine.composition}</p>
        <p className="text-small text-muted">
          {medicine.form} · {medicine.pack}
          {medicine.manufacturer ? ` · ${medicine.manufacturer}` : ""} · MRP{" "}
          {formatINR(medicine.mrp)}
        </p>
        {medicine.description && <p className="text-body">{medicine.description}</p>}
        {medicine.prescription_required && (
          <p className="bg-warning-soft text-small rounded-lg p-3">
            You'll need a prescription from an AarogyaHub consultation or an uploaded prescription
            to order this.
          </p>
        )}
      </Card>

      <section aria-labelledby="offers-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="offers-heading" className="text-h3">
            Pharmacies that have it
          </h2>
          <Button variant="outline" size="sm" onClick={locate}>
            <LocateFixed aria-hidden /> Nearest first
          </Button>
        </div>

        {medicine.offers.length === 0 ? (
          <Card className="p-6">
            <p className="text-body text-muted">No partner pharmacy has this in stock right now.</p>
          </Card>
        ) : (
          <ul aria-label="Pharmacies" className="flex flex-col gap-3">
            {medicine.offers.map((offer) => {
              const inCart =
                cart?.pharmacyId === offer.pharmacy_id
                  ? cart.items.find((item) => item.medicineId === medicine.id)?.quantity
                  : undefined;
              return (
                <li key={offer.stock_id}>
                  <Card className="flex flex-wrap items-center gap-4 p-4">
                    <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                      <Store className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-body font-semibold">{offer.pharmacy_name}</h3>
                      <p className="text-small text-muted">{offer.address}</p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <Badge tone={offer.open_now ? "success" : "neutral"}>
                          {offer.open_now ? "Open now" : "Closed now"}
                        </Badge>
                        <Badge tone="neutral">
                          {offer.delivery_fee
                            ? `Delivery ${formatINR(offer.delivery_fee)}`
                            : "Free delivery"}
                        </Badge>
                        {offer.distance_km !== null && (
                          <Badge tone="neutral">{offer.distance_km} km</Badge>
                        )}
                        {offer.quantity < 10 && (
                          <Badge tone="warning">Only {offer.quantity} left</Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <p className="text-h4 font-semibold">{formatINR(offer.price)}</p>
                      <Button
                        onClick={() => add(offer)}
                        aria-label={`Add to cart from ${offer.pharmacy_name}`}
                      >
                        <ShoppingCart aria-hidden />{" "}
                        {inCart ? `In cart (${inCart})` : "Add to cart"}
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal open={switching !== null} onClose={() => setSwitching(null)} label="Start a new cart?">
        <div className="flex flex-col gap-4 p-6">
          <h2 className="text-h3">Start a new cart?</h2>
          <p className="text-body text-muted">
            Your cart has medicines from {cart?.pharmacyName}. One order comes from one pharmacy, so
            adding this will empty your cart first.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSwitching(null)}>
              Keep my cart
            </Button>
            <Button
              onClick={() => {
                if (switching) addToCart(medicine, switching);
                setSwitching(null);
                toast.success(`Added ${medicine.name} to a new cart`);
              }}
            >
              Empty cart and add
            </Button>
          </div>
        </div>
      </Modal>
    </ShopShell>
  );
}
