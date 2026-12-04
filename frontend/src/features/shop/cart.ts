import { useSyncExternalStore } from "react";
import type { ShopMedicine, Offer } from "@/api/types";

const STORAGE_KEY = "ah-cart";

export interface CartItem {
  medicineId: string;
  name: string;
  pack: string;
  price: number;
  quantity: number;
  stock: number;
  prescriptionRequired: boolean;
}

export interface Cart {
  pharmacyId: string;
  pharmacyName: string;
  deliveryFee: number;
  minOrder: number;
  items: CartItem[];
}

const listeners = new Set<() => void>();
let current = load();

function load(): Cart | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Cart | null;
  } catch {
    return null;
  }
}

function save(cart: Cart | null) {
  current = cart && cart.items.length > 0 ? cart : null;
  try {
    if (current) localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  } finally {
    listeners.forEach((listener) => listener());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCart() {
  return useSyncExternalStore(subscribe, () => current);
}

export function cartCount(cart: Cart | null) {
  return cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
}

export function cartSubtotal(cart: Cart | null) {
  return cart?.items.reduce((sum, item) => sum + item.price * item.quantity, 0) ?? 0;
}

export function isFromAnotherPharmacy(offer: Offer) {
  return current !== null && current.pharmacyId !== offer.pharmacy_id;
}

export function addToCart(medicine: ShopMedicine, offer: Offer) {
  const base: Cart =
    current && current.pharmacyId === offer.pharmacy_id
      ? current
      : {
          pharmacyId: offer.pharmacy_id,
          pharmacyName: offer.pharmacy_name,
          deliveryFee: offer.delivery_fee,
          minOrder: offer.min_order,
          items: [],
        };
  const existing = base.items.find((item) => item.medicineId === medicine.id);
  const items = existing
    ? base.items.map((item) =>
        item === existing
          ? { ...item, quantity: Math.min(item.quantity + 1, offer.quantity), price: offer.price }
          : item,
      )
    : [
        ...base.items,
        {
          medicineId: medicine.id,
          name: medicine.name,
          pack: medicine.pack,
          price: offer.price,
          quantity: 1,
          stock: offer.quantity,
          prescriptionRequired: medicine.prescription_required,
        },
      ];
  save({ ...base, items });
}

export function setQuantity(medicineId: string, quantity: number) {
  if (!current) return;
  const items = current.items
    .map((item) =>
      item.medicineId === medicineId
        ? { ...item, quantity: Math.min(quantity, item.stock, 50) }
        : item,
    )
    .filter((item) => item.quantity > 0);
  save({ ...current, items });
}

export function clearCart() {
  save(null);
}
