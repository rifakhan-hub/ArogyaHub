import { api } from "./client";
import type {
  ShopMedicine,
  ShopMedicineInput,
  Order,
  OrderInput,
  PaymentResult,
  PaymentStart,
} from "./types";

export async function placeOrder(input: OrderInput) {
  const res = await api.post<Order>("/orders", input);
  return res.data;
}

export async function cancelOrder(id: string) {
  const res = await api.post<Order>(`/orders/${id}/cancel`);
  return res.data;
}

export async function startPayment(id: string) {
  const res = await api.post<PaymentStart>(`/orders/${id}/payment`);
  return res.data;
}

export async function verifyPayment(id: string, result: PaymentResult) {
  const res = await api.post<Order>(`/orders/${id}/payment/verify`, result);
  return res.data;
}

export async function addMedicine(input: ShopMedicineInput) {
  const res = await api.post<ShopMedicine>("/admin/medicines", input);
  return res.data;
}

export async function updateMedicine(id: string, input: ShopMedicineInput) {
  const res = await api.put<ShopMedicine>(`/admin/medicines/${id}`, input);
  return res.data;
}
