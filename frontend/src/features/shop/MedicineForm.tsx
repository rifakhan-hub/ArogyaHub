import { useState } from "react";
import type { ShopMedicine, ShopMedicineInput } from "@/api/types";
import { Field } from "@/components/ui/Field";
import { Input, Textarea } from "@/components/ui/Input";

export interface MedicineFormState {
  name: string;
  composition: string;
  form: string;
  pack: string;
  manufacturer: string;
  mrp: string;
  prescription_required: boolean;
  description: string;
  is_active: boolean;
}

type Errors = Partial<Record<keyof MedicineFormState, string>>;

export function medicineForm(medicine?: ShopMedicine | null): MedicineFormState {
  return {
    name: medicine?.name ?? "",
    composition: medicine?.composition ?? "",
    form: medicine?.form ?? "Tablet",
    pack: medicine?.pack ?? "",
    manufacturer: medicine?.manufacturer ?? "",
    mrp: medicine ? String(medicine.mrp) : "",
    prescription_required: medicine?.prescription_required ?? false,
    description: medicine?.description ?? "",
    is_active: medicine?.is_active ?? true,
  };
}

export function validateMedicine(form: MedicineFormState): Errors {
  const errors: Errors = {};
  if (form.name.trim().length < 2) errors.name = "Enter the medicine name";
  if (form.composition.trim().length < 2) errors.composition = "Enter the salt and strength";
  if (form.form.trim().length < 2) errors.form = "Enter the form, like Tablet";
  if (form.pack.trim().length < 2) errors.pack = "Enter the pack, like Strip of 10";
  if (!(Number(form.mrp) >= 1)) errors.mrp = "Enter the MRP in rupees";
  return errors;
}

export function toMedicineInput(form: MedicineFormState): ShopMedicineInput {
  return {
    ...form,
    manufacturer: form.manufacturer.trim() || null,
    description: form.description.trim() || null,
    mrp: Math.round(Number(form.mrp)),
  };
}

export function useMedicineForm(medicine?: ShopMedicine | null) {
  const [form, setForm] = useState(() => medicineForm(medicine));
  const [errors, setErrors] = useState<Errors>({});

  function check() {
    const found = validateMedicine(form);
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  return { form, setForm, errors, setErrors, check };
}

export function MedicineFields({
  form,
  errors,
  onChange,
  showActive = false,
}: {
  form: MedicineFormState;
  errors: Errors;
  onChange: (form: MedicineFormState) => void;
  showActive?: boolean;
}) {
  const text = (key: keyof MedicineFormState) => ({
    value: form[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange({ ...form, [key]: e.target.value }),
  });

  return (
    <div className="flex flex-col gap-4">
      <Field label="Name" id="medicine-name" error={errors.name}>
        <Input {...text("name")} placeholder="Paracetamol 500" />
      </Field>
      <Field label="Salt and strength" id="medicine-composition" error={errors.composition}>
        <Input {...text("composition")} placeholder="Paracetamol 500 mg" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Form" id="medicine-form" error={errors.form}>
          <Input {...text("form")} />
        </Field>
        <Field label="Pack" id="medicine-pack" error={errors.pack}>
          <Input {...text("pack")} placeholder="Strip of 10" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Manufacturer" id="medicine-manufacturer" optional>
          <Input {...text("manufacturer")} />
        </Field>
        <Field label="MRP (₹)" id="medicine-mrp" error={errors.mrp}>
          <Input {...text("mrp")} inputMode="numeric" />
        </Field>
      </div>
      <Field label="Description" id="medicine-description" optional>
        <Textarea rows={2} {...text("description")} />
      </Field>
      <label className="text-body flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.prescription_required}
          onChange={(e) => onChange({ ...form, prescription_required: e.target.checked })}
        />
        Needs a doctor's prescription
      </label>
      {showActive && (
        <label className="text-body flex items-center gap-2">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => onChange({ ...form, is_active: e.target.checked })}
          />
          Show in the shop
        </label>
      )}
    </div>
  );
}
