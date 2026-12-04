import { LocateFixed } from "lucide-react";
import { useState } from "react";
import type { PartnerPharmacy, PharmacySettingsInput } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { isPhone } from "@/lib/validators";

export interface SettingsForm {
  phone: string;
  open_24_hours: boolean;
  opens_at: string;
  closes_at: string;
  delivery_fee: string;
  min_order: string;
}

export interface PharmacyForm extends Omit<SettingsForm, "phone"> {
  pharmacy_name: string;
  drug_licence_number: string;
  gstin: string;
  address: string;
  pharmacy_city: string;
  pincode: string;
  latitude: string;
  longitude: string;
}

export type PharmacyErrors = Partial<Record<keyof PharmacyForm | "phone", string>>;

export const EMPTY_PHARMACY: PharmacyForm = {
  pharmacy_name: "",
  drug_licence_number: "",
  gstin: "",
  address: "",
  pharmacy_city: "",
  pincode: "",
  latitude: "",
  longitude: "",
  open_24_hours: false,
  opens_at: "09:00",
  closes_at: "21:00",
  delivery_fee: "0",
  min_order: "0",
};

export function settingsFromPharmacy(p: PartnerPharmacy): SettingsForm {
  return {
    phone: p.phone,
    open_24_hours: p.open_24_hours,
    opens_at: p.opens_at?.slice(0, 5) ?? "09:00",
    closes_at: p.closes_at?.slice(0, 5) ?? "21:00",
    delivery_fee: String(p.delivery_fee),
    min_order: String(p.min_order),
  };
}

function isWholeRupees(value: string, max: number) {
  const n = Number(value);
  return value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= max;
}

export function validateSettings(form: Omit<SettingsForm, "phone">, phone: string): PharmacyErrors {
  const errors: PharmacyErrors = {};
  if (!isPhone(phone)) errors.phone = "Enter the pharmacy's phone number";
  if (
    !form.open_24_hours &&
    (!form.opens_at || !form.closes_at || form.opens_at === form.closes_at)
  )
    errors.opens_at = "Give the opening and closing times, or tick open 24 hours";
  if (!isWholeRupees(form.delivery_fee, 1000)) errors.delivery_fee = "Enter 0 to 1000";
  if (!isWholeRupees(form.min_order, 10000)) errors.min_order = "Enter 0 to 10000";
  return errors;
}

export function validatePharmacy(form: PharmacyForm, phone: string): PharmacyErrors {
  const errors = validateSettings(form, phone);
  if (form.pharmacy_name.trim().length < 2) errors.pharmacy_name = "Enter the pharmacy's name";
  if (form.drug_licence_number.trim().length < 5)
    errors.drug_licence_number = "Enter the drug licence number";
  if (form.gstin.trim() && !/^[0-9A-Za-z]{15}$/.test(form.gstin.trim()))
    errors.gstin = "A GSTIN has 15 letters and numbers";
  if (form.address.trim().length < 5) errors.address = "Enter the shop's address";
  if (form.pharmacy_city.trim().length < 2) errors.pharmacy_city = "Enter the city";
  if (!/^[1-9][0-9]{5}$/.test(form.pincode)) errors.pincode = "Use a 6-digit pincode";
  if (form.latitude === "" || form.longitude === "")
    errors.latitude = "Set the shop's location on the map";
  return errors;
}

export function toSettingsInput(
  form: Omit<SettingsForm, "phone">,
  phone: string,
): PharmacySettingsInput {
  return {
    phone: phone.trim(),
    open_24_hours: form.open_24_hours,
    opens_at: form.open_24_hours ? null : form.opens_at,
    closes_at: form.open_24_hours ? null : form.closes_at,
    delivery_fee: Number(form.delivery_fee),
    min_order: Number(form.min_order),
  };
}

export function toPharmacyInput(form: PharmacyForm) {
  return {
    pharmacy_name: form.pharmacy_name.trim(),
    drug_licence_number: form.drug_licence_number.trim(),
    gstin: form.gstin.trim() || null,
    address: form.address.trim(),
    pharmacy_city: form.pharmacy_city.trim(),
    pincode: form.pincode,
    latitude: Number(form.latitude),
    longitude: Number(form.longitude),
  };
}

export function ShopFields({
  form,
  errors,
  onChange,
}: {
  form: PharmacyForm;
  errors: PharmacyErrors;
  onChange: (form: PharmacyForm) => void;
}) {
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const set = (key: keyof PharmacyForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...form, [key]: e.target.value });

  function locate() {
    if (!navigator.geolocation) return setLocationError("This browser can't share its location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onChange({
          ...form,
          latitude: p.coords.latitude.toFixed(6),
          longitude: p.coords.longitude.toFixed(6),
        });
        setLocationError("");
        setLocating(false);
      },
      () => {
        setLocationError("We couldn't get the location. Allow it in your browser and try again.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Field label="Pharmacy name" id="shop-name" error={errors.pharmacy_name}>
        <Input value={form.pharmacy_name} onChange={set("pharmacy_name")} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Drug licence number" id="shop-licence" error={errors.drug_licence_number}>
          <Input value={form.drug_licence_number} onChange={set("drug_licence_number")} />
        </Field>
        <Field label="GSTIN" id="shop-gstin" optional error={errors.gstin}>
          <Input value={form.gstin} onChange={set("gstin")} maxLength={15} />
        </Field>
      </div>
      <Field label="Shop address" id="shop-address" error={errors.address}>
        <Input value={form.address} onChange={set("address")} autoComplete="street-address" />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="City" id="shop-city" error={errors.pharmacy_city}>
          <Input value={form.pharmacy_city} onChange={set("pharmacy_city")} />
        </Field>
        <Field label="Pincode" id="shop-pincode" error={errors.pincode}>
          <Input value={form.pincode} onChange={set("pincode")} inputMode="numeric" maxLength={6} />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-small font-semibold">Shop location</p>
        <p className="text-small text-muted">
          Stand inside your shop and use your location, so patients find you on the map.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={locate} loading={locating}>
            <LocateFixed aria-hidden /> Use my location
          </Button>
          {form.latitude && (
            <span className="text-small text-muted">
              {form.latitude}, {form.longitude}
            </span>
          )}
        </div>
        {(locationError || errors.latitude) && (
          <p role="alert" className="text-small text-danger">
            {locationError || errors.latitude}
          </p>
        )}
      </div>
    </div>
  );
}

export function HoursFields({
  form,
  errors,
  onChange,
}: {
  form: Omit<SettingsForm, "phone">;
  errors: PharmacyErrors;
  onChange: (key: keyof SettingsForm, value: string | boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <label className="text-body flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.open_24_hours}
          onChange={(e) => onChange("open_24_hours", e.target.checked)}
          className="accent-primary size-4"
        />
        Open 24 hours
      </label>
      {!form.open_24_hours && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Opens at" id="shop-opens" error={errors.opens_at}>
            <Input
              type="time"
              value={form.opens_at}
              onChange={(e) => onChange("opens_at", e.target.value)}
            />
          </Field>
          <Field label="Closes at" id="shop-closes">
            <Input
              type="time"
              value={form.closes_at}
              onChange={(e) => onChange("closes_at", e.target.value)}
            />
          </Field>
        </div>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Delivery fee (₹)" id="shop-fee" error={errors.delivery_fee}>
          <Input
            value={form.delivery_fee}
            onChange={(e) => onChange("delivery_fee", e.target.value)}
            inputMode="numeric"
          />
        </Field>
        <Field label="Minimum order (₹)" id="shop-min" error={errors.min_order}>
          <Input
            value={form.min_order}
            onChange={(e) => onChange("min_order", e.target.value)}
            inputMode="numeric"
          />
        </Field>
      </div>
    </div>
  );
}
