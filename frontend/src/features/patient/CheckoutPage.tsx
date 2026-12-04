import { useState } from "react";
import { Link, Navigate } from "react-router";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { placeOrder } from "@/api/shop";
import type { CheckoutOptions, DeliveryInput, PaymentMethod } from "@/api/types";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Field } from "@/components/ui/Field";
import { Input, Textarea } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { cartSubtotal, clearCart, useCart } from "@/features/shop/cart";
import { payOnline } from "@/features/shop/razorpay";
import { RxBadge, Totals } from "@/features/shop/shared";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/cn";
import { formatINR } from "@/lib/format";
import { isPhone } from "@/lib/validators";

type Errors = Partial<Record<keyof DeliveryInput | "prescription", string>>;

function validate(form: DeliveryInput, needsPrescription: boolean, prescription: string): Errors {
  const errors: Errors = {};
  if (form.delivery_name.trim().length < 2) errors.delivery_name = "Enter the name to deliver to";
  if (!isPhone(form.delivery_phone)) errors.delivery_phone = "Enter a 10-digit phone number";
  if (form.delivery_address.trim().length < 5) errors.delivery_address = "Enter the full address";
  if (form.delivery_city.trim().length < 2) errors.delivery_city = "Enter the city";
  if (!/^[1-9][0-9]{5}$/.test(form.delivery_pincode))
    errors.delivery_pincode = "Use a 6-digit pincode";
  if (needsPrescription && !prescription) errors.prescription = "Choose a prescription";
  return errors;
}

export default function CheckoutPage() {
  const cart = useCart();
  const { user } = useAuth();
  const options = useApi<CheckoutOptions>("/orders/checkout-options");
  const [form, setForm] = useState<DeliveryInput>({
    delivery_name: user?.name ?? "",
    delivery_phone: user?.phone ?? "",
    delivery_address: "",
    delivery_city: user?.city ?? "",
    delivery_pincode: "",
  });
  const [prescription, setPrescription] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("cod");
  const [errors, setErrors] = useState<Errors>({});
  const [placing, setPlacing] = useState(false);
  const [placedId, setPlacedId] = useState<string | null>(null);

  if (placedId) return <Navigate to={`/patient/orders/${placedId}`} replace />;
  if (!cart) return <Navigate to="/cart" replace />;
  if (options.error) return <ErrorMessage error={options.error} onRetry={options.reload} />;
  if (!options.data) return <Spinner />;

  const needsPrescription = cart.items.some((item) => item.prescriptionRequired);
  const subtotal = cartSubtotal(cart);
  const set =
    (key: keyof DeliveryInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cart) return;
    const found = validate(form, needsPrescription, prescription);
    setErrors(found);
    if (Object.keys(found).length) return;

    const [kind, id] = prescription.split(":");
    setPlacing(true);
    try {
      const order = await placeOrder({
        ...form,
        pharmacy_id: Number(cart.pharmacyId),
        items: cart.items.map((item) => ({
          medicine_id: Number(item.medicineId),
          quantity: item.quantity,
        })),
        payment_method: payment,
        prescription_appointment_id:
          needsPrescription && kind === "consultation" ? Number(id) : null,
        prescription_report_id: needsPrescription && kind === "report" ? Number(id) : null,
      });
      if (payment === "razorpay") {
        const paid = await payOnline(order.id).catch(() => false);
        if (paid) toast.success("Payment received. Your order is placed.");
        else toast.warning("Order saved, but not paid yet. You can pay from the order page.");
      } else {
        toast.success("Order placed. Pay in cash when it arrives.");
      }
      clearCart();
      setPlacedId(order.id);
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <title>Checkout · AarogyaHub</title>
      <PageHeader title="Checkout" description={`Your order from ${cart.pharmacyName}`} />

      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]"
      >
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4 p-6">
            <h2 className="text-h4 font-semibold">Delivery address</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" id="delivery_name" error={errors.delivery_name}>
                <Input
                  value={form.delivery_name}
                  onChange={set("delivery_name")}
                  autoComplete="name"
                />
              </Field>
              <Field label="Phone" id="delivery_phone" error={errors.delivery_phone}>
                <Input
                  value={form.delivery_phone}
                  onChange={set("delivery_phone")}
                  autoComplete="tel"
                />
              </Field>
            </div>
            <Field label="Address" id="delivery_address" error={errors.delivery_address}>
              <Textarea
                rows={2}
                value={form.delivery_address}
                onChange={set("delivery_address")}
                autoComplete="street-address"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" id="delivery_city" error={errors.delivery_city}>
                <Input value={form.delivery_city} onChange={set("delivery_city")} />
              </Field>
              <Field label="Pincode" id="delivery_pincode" error={errors.delivery_pincode}>
                <Input
                  value={form.delivery_pincode}
                  onChange={set("delivery_pincode")}
                  inputMode="numeric"
                  maxLength={6}
                />
              </Field>
            </div>
          </Card>

          {needsPrescription && (
            <Card className="flex flex-col gap-3 p-6">
              <h2 className="text-h4 font-semibold">Prescription</h2>
              <p className="text-small text-muted">
                Some medicines need a doctor's prescription. The pharmacy checks it before sending
                your order.
              </p>
              {options.data.prescriptions.length === 0 ? (
                <p className="bg-warning-soft text-small rounded-lg p-3">
                  You don't have a prescription yet.{" "}
                  <Link to="/patient/reports" className="text-primary font-semibold underline">
                    Upload one to your reports
                  </Link>{" "}
                  or book a consultation.
                </p>
              ) : (
                <fieldset className="flex flex-col gap-2">
                  <legend className="sr-only">Choose a prescription</legend>
                  {options.data.prescriptions.map((p) => {
                    const value = `${p.kind}:${p.id}`;
                    return (
                      <label
                        key={value}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-lg border p-3",
                          prescription === value
                            ? "border-primary bg-primary-soft"
                            : "border-border",
                        )}
                      >
                        <input
                          type="radio"
                          name="prescription"
                          value={value}
                          checked={prescription === value}
                          onChange={() => setPrescription(value)}
                          className="mt-1"
                        />
                        <span>
                          <span className="text-body block font-medium">
                            {p.kind === "consultation"
                              ? `Consultation with ${p.label}`
                              : `Uploaded: ${p.label}`}
                          </span>
                          {p.medicines.length > 0 && (
                            <span className="text-small text-muted block">
                              {p.medicines.join(", ")}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
              {errors.prescription && (
                <p role="alert" className="text-small text-danger">
                  {errors.prescription}
                </p>
              )}
            </Card>
          )}

          <Card className="flex flex-col gap-3 p-6">
            <h2 className="text-h4 font-semibold">Payment</h2>
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Payment method</legend>
              <PaymentChoice
                label="Cash on delivery"
                hint="Pay in cash or UPI when the medicines arrive."
                checked={payment === "cod"}
                onChange={() => setPayment("cod")}
              />
              {options.data.online_payment && (
                <PaymentChoice
                  label="Pay online"
                  hint="Card, UPI or net banking through Razorpay."
                  checked={payment === "razorpay"}
                  onChange={() => setPayment("razorpay")}
                />
              )}
            </fieldset>
          </Card>
        </div>

        <Card className="flex flex-col gap-4 p-6">
          <h2 className="text-h4 font-semibold">Order summary</h2>
          <ul className="flex flex-col gap-2">
            {cart.items.map((item) => (
              <li key={item.medicineId} className="text-small flex justify-between gap-3">
                <span>
                  {item.name} × {item.quantity}
                  {item.prescriptionRequired && (
                    <span className="ml-2">
                      <RxBadge />
                    </span>
                  )}
                </span>
                <span>{formatINR(item.price * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <Totals subtotal={subtotal} deliveryFee={cart.deliveryFee} />
          <Button type="submit" loading={placing}>
            {payment === "razorpay"
              ? `Pay ${formatINR(subtotal + cart.deliveryFee)}`
              : "Place order"}
          </Button>
          <Link to="/cart" className={buttonClass("ghost")}>
            Back to cart
          </Link>
        </Card>
      </form>
    </div>
  );
}

function PaymentChoice({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className={cn(
        "grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 rounded-lg border p-3",
        checked ? "border-primary bg-primary-soft" : "border-border",
      )}
    >
      <input type="radio" name="payment" checked={checked} onChange={onChange} className="mt-1" />
      <span className="text-body font-medium">{label}</span>
      <span className="text-small text-muted col-start-2">{hint}</span>
    </label>
  );
}
