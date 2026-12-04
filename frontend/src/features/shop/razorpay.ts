import { startPayment, verifyPayment } from "@/api/shop";
import type { PaymentResult } from "@/api/types";

const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

interface RazorpayCheckout {
  open: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout;
  }
}

function loadScript() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("We couldn't load Razorpay. Check your connection."));
    document.body.appendChild(script);
  });
}

export async function payOnline(orderId: string) {
  const payment = await startPayment(orderId);
  await loadScript();

  return new Promise<boolean>((resolve, reject) => {
    const Razorpay = window.Razorpay;
    if (!Razorpay) return reject(new Error("We couldn't load Razorpay."));
    new Razorpay({
      key: payment.key_id,
      amount: payment.amount,
      currency: payment.currency,
      order_id: payment.razorpay_order_id,
      name: "AarogyaHub",
      description: `Medicine order #${orderId}`,
      prefill: { name: payment.name, email: payment.email, contact: payment.phone ?? "" },
      theme: { color: "#147058" },
      handler: (result: PaymentResult) =>
        verifyPayment(orderId, result).then(() => resolve(true), reject),
      modal: { ondismiss: () => resolve(false) },
    }).open();
  });
}
