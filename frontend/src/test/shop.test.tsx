import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { placeOrder } from "@/api/shop";
import type { OrderInput } from "@/api/types";
import { addToCart, clearCart } from "@/features/shop/cart";
import { renderApp, signInAs } from "./render";
import { medicines, orders, stock } from "./server";

type User = ReturnType<typeof userEvent.setup>;

afterEach(() => clearCart());

function offer(index: number) {
  const item = stock[index];
  return {
    stock_id: item.id,
    pharmacy_id: "70",
    pharmacy_name: "Care Plus Pharmacy",
    address: "SCO 12, Sector 17-C, Chandigarh",
    open_now: true,
    delivery_fee: 30,
    min_order: 100,
    price: item.price,
    quantity: item.quantity,
    distance_km: null,
  };
}

const DELIVERY = {
  delivery_name: "Priya Sharma",
  delivery_phone: "+919800000001",
  delivery_address: "House 12, Sector 22-B",
  delivery_city: "Chandigarh",
  delivery_pincode: "160022",
};

async function anOrder() {
  const input: OrderInput = {
    ...DELIVERY,
    pharmacy_id: 70,
    items: [{ medicine_id: 80, quantity: 4 }],
    payment_method: "cod",
    prescription_appointment_id: null,
    prescription_report_id: null,
  };
  return placeOrder(input);
}

async function fillAddress(user: User) {
  await screen.findByRole("heading", { name: "Checkout" });
  await user.type(screen.getByLabelText("Phone"), "+919800000001");
  await user.type(screen.getByLabelText("Address"), "House 12, Sector 22-B");
  await user.type(screen.getByLabelText("Pincode"), "160022");
}

describe("medicine shop", () => {
  it("finds a medicine and adds it to the cart", async () => {
    const user = userEvent.setup();
    renderApp("/medicines");

    const list = within(await screen.findByRole("list", { name: "Medicines" }));
    expect(list.getByText("from ₹25")).toBeInTheDocument();
    expect(list.getByText("Prescription needed")).toBeInTheDocument();

    await user.click(list.getByText("Paracetamol 500"));
    await user.click(
      await screen.findByRole("button", { name: "Add to cart from Care Plus Pharmacy" }),
    );

    expect(await screen.findByRole("link", { name: "Cart, 1 item" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add to cart from Care Plus Pharmacy" }),
    ).toHaveTextContent("In cart (1)");
  });

  it("asks for the pharmacy's minimum order in the cart", async () => {
    addToCart(medicines[0], offer(0));
    const user = userEvent.setup();
    renderApp("/cart");

    expect(await screen.findByText(/needs an order of at least ₹100/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();

    for (let i = 0; i < 3; i++) {
      await user.click(screen.getByRole("button", { name: "One more Paracetamol 500" }));
    }
    expect(screen.queryByText(/needs an order of at least/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log in to checkout" })).toHaveAttribute(
      "href",
      "/patient/checkout",
    );
    expect(screen.getByText("₹130")).toBeInTheDocument();
  });

  it("places a cash on delivery order", async () => {
    signInAs("patient");
    addToCart(medicines[0], offer(0));
    addToCart(medicines[0], offer(0));
    addToCart(medicines[0], offer(0));
    addToCart(medicines[0], offer(0));
    const user = userEvent.setup();
    renderApp("/patient/checkout");

    await screen.findByRole("heading", { name: "Checkout" });
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(screen.getByText("Use a 6-digit pincode")).toBeInTheDocument();

    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Place order" }));

    expect(await screen.findByRole("heading", { name: /^Order #/ })).toBeInTheDocument();
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      payment_method: "cod",
      subtotal: 100,
      delivery_pincode: "160022",
    });
    expect(localStorage.getItem("ah-cart")).toBeNull();
  });

  it("needs a prescription for prescription medicines", async () => {
    signInAs("patient");
    addToCart(medicines[1], offer(1));
    const user = userEvent.setup();
    renderApp("/patient/checkout");

    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a prescription");

    await user.click(screen.getByLabelText(/Consultation with Dr. Anjali Mehta/));
    await user.click(screen.getByRole("button", { name: "Place order" }));

    expect(await screen.findByRole("heading", { name: /^Order #/ })).toBeInTheDocument();
    expect(orders[0].prescription?.kind).toBe("consultation");
  });

  it("lets the patient cancel an order", async () => {
    signInAs("patient");
    const order = await anOrder();
    const user = userEvent.setup();
    renderApp("/patient/orders");

    await user.click(await screen.findByText(`Order #${order.id} · Care Plus Pharmacy`));
    await user.click(await screen.findByRole("button", { name: "Cancel order" }));

    expect(await screen.findByText("Order cancelled")).toBeInTheDocument();
    expect(orders[0].status).toBe("cancelled");
  });
});

describe("pharmacy portal", () => {
  it("confirms a new order and moves it along", async () => {
    const order = await anOrder();
    signInAs("pharmacy");
    const user = userEvent.setup();
    renderApp("/pharmacy/orders");

    const card = within(
      (await screen.findByText(`Order #${order.id} · Priya Sharma`)).closest("li")!,
    );
    expect(card.getByText("Paracetamol 500")).toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Confirm order" }));

    expect(await screen.findByText("No orders here")).toBeInTheDocument();
    expect(orders[0].status).toBe("confirmed");

    await user.click(screen.getByRole("tab", { name: "Being prepared" }));
    await user.click(await screen.findByRole("button", { name: "Mark packed" }));
    expect(await screen.findByRole("button", { name: "Out for delivery" })).toBeInTheDocument();
    expect(orders[0].status).toBe("packed");
  });

  it("updates stock and keeps the price under the MRP", async () => {
    signInAs("pharmacy");
    const user = userEvent.setup();
    renderApp("/pharmacy/stock");

    expect(await screen.findByText("4 left")).toBeInTheDocument();
    await user.click(screen.getByText("Amoxicillin 500"));
    const panel = await screen.findByRole("dialog", { name: "Stock details" });

    await user.clear(within(panel).getByLabelText("Your price (₹)"));
    await user.type(within(panel).getByLabelText("Your price (₹)"), "999");
    await user.click(within(panel).getByRole("button", { name: "Save" }));
    expect(within(panel).getByText(/can't be more than the MRP/)).toBeInTheDocument();

    await user.clear(within(panel).getByLabelText("Your price (₹)"));
    await user.type(within(panel).getByLabelText("Your price (₹)"), "100");
    await user.clear(within(panel).getByLabelText("How many you have"));
    await user.type(within(panel).getByLabelText("How many you have"), "50");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Updated Amoxicillin 500")).toBeInTheDocument();
    expect(stock[1]).toMatchObject({ price: 100, quantity: 50 });
  });
});

describe("admin medicines", () => {
  it("adds a medicine to the catalogue", async () => {
    signInAs("admin");
    const user = userEvent.setup();
    renderApp("/admin/medicines");

    await user.click(await screen.findByRole("button", { name: "Add medicine" }));
    const panel = await screen.findByRole("dialog", { name: "Add medicine" });
    await user.click(within(panel).getByRole("button", { name: "Add medicine" }));
    expect(within(panel).getByText("Enter the MRP in rupees")).toBeInTheDocument();

    await user.type(within(panel).getByLabelText("Name"), "Cetirizine 10");
    await user.type(within(panel).getByLabelText("Salt and strength"), "Cetirizine 10 mg");
    await user.type(within(panel).getByLabelText("Pack"), "Strip of 10");
    await user.type(within(panel).getByLabelText("MRP (₹)"), "25");
    await user.click(within(panel).getByRole("button", { name: "Add medicine" }));

    expect(await screen.findByText("Added Cetirizine 10")).toBeInTheDocument();
    expect(medicines.at(-1)).toMatchObject({
      name: "Cetirizine 10",
      mrp: 25,
      prescription_required: false,
    });
  });
});
