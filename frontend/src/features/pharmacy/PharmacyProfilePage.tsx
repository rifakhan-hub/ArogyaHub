import { useState } from "react";
import { toast } from "sonner";
import type { ApiError } from "@/api/client";
import { updatePharmacySettings } from "@/api/pharmacies";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { DetailList } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { SecurityCard } from "@/features/security/SecurityCard";
import {
  HoursFields,
  type PharmacyErrors,
  settingsFromPharmacy,
  toSettingsInput,
  validateSettings,
} from "./pharmacyForm";
import { usePharmacy } from "./PharmacyLayout";

export default function PharmacyProfilePage() {
  const { pharmacy, reload } = usePharmacy();
  const [form, setForm] = useState(() => settingsFromPharmacy(pharmacy));
  const [errors, setErrors] = useState<PharmacyErrors>({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateSettings(form, form.phone);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      await updatePharmacySettings(toSettingsInput(form, form.phone));
      toast.success("Saved");
      reload();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <title>Profile · AarogyaHub Pharmacy</title>
      <PageHeader
        title="Profile"
        description="Your hours and delivery charges, as patients see them."
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
            <Field label="Phone" id="pharmacy-phone" error={errors.phone}>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
            <HoursFields
              form={form}
              errors={errors}
              onChange={(key, value) => setForm({ ...form, [key]: value })}
            />
            <Button type="submit" loading={saving} className="self-start">
              Save changes
            </Button>
          </form>
        </Card>
        <Card className="p-6">
          <h2 className="text-h4 mb-4 font-semibold">Registered details</h2>
          <DetailList
            items={[
              ["Pharmacy", pharmacy.name],
              ["Drug licence", pharmacy.drug_licence_number],
              ["GSTIN", pharmacy.gstin ?? "—"],
              ["Address", `${pharmacy.address}, ${pharmacy.city} ${pharmacy.pincode}`],
              ["Login email", pharmacy.email],
            ]}
          />
          <p className="text-small text-muted mt-4">To change these, contact AarogyaHub support.</p>
        </Card>
      </div>
      <SecurityCard />
    </div>
  );
}
