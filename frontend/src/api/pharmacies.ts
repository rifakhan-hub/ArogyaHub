import { api } from "./client";
import type {
  ShopMedicine,
  ShopMedicineInput,
  Order,
  OrderAction,
  PartnerPharmacy,
  PharmacyRegisterInput,
  PharmacySettingsInput,
  StockItem,
} from "./types";

export async function registerPharmacy(input: PharmacyRegisterInput) {
  const res = await api.post<PartnerPharmacy>("/auth/register/pharmacy", input);
  return res.data;
}

export async function addPharmacy(input: PharmacyRegisterInput) {
  const res = await api.post<PartnerPharmacy>("/admin/pharmacies", input);
  return res.data;
}

export async function reviewPharmacy(id: string, action: "approve" | "reject", reason?: string) {
  const res = await api.post<PartnerPharmacy>(`/admin/pharmacies/${id}/verify`, { action, reason });
  return res.data;
}

export async function updatePharmacySettings(input: PharmacySettingsInput) {
  const res = await api.put<PartnerPharmacy>("/pharmacy/me", input);
  return res.data;
}

export async function addStock(medicineId: string, price: number, quantity: number) {
  const res = await api.post<StockItem>("/pharmacy/me/stock", {
    medicine_id: Number(medicineId),
    price,
    quantity,
  });
  return res.data;
}

export async function updateStock(id: string, price: number, quantity: number) {
  const res = await api.put<StockItem>(`/pharmacy/me/stock/${id}`, { price, quantity });
  return res.data;
}

export async function removeStock(id: string) {
  await api.delete(`/pharmacy/me/stock/${id}`);
}

export async function suggestMedicine(input: ShopMedicineInput) {
  const res = await api.post<ShopMedicine>("/pharmacy/me/medicines", input);
  return res.data;
}

export async function changeOrderStatus(id: string, action: OrderAction, reason?: string) {
  const res = await api.post<Order>(`/pharmacy/me/orders/${id}/status`, { action, reason });
  return res.data;
}
