import { AlertCircle } from "lucide-react";
import { useState } from "react";
import type { ApiError } from "@/api/client";
import type { PharmacyRegisterInput } from "@/api/types";
import { Button } from "@/components/ui/Button";
import {
  AccountFields,
  type AccountErrors,
  EMPTY_ACCOUNT,
  toAccountInput,
  validateAccount,
} from "@/features/auth/accountFields";
import { cn } from "@/lib/cn";
import {
  EMPTY_PHARMACY,
  HoursFields,
  type PharmacyErrors,
  type PharmacyForm,
  ShopFields,
  toPharmacyInput,
  toSettingsInput,
  validatePharmacy,
} from "./pharmacyForm";

interface NewPharmacyFormProps {
  idPrefix: string;
  submitLabel: string;
  columns?: 1 | 2;
  onSubmit: (input: PharmacyRegisterInput) => Promise<void>;
}

export function NewPharmacyForm({
  idPrefix,
  submitLabel,
  columns = 2,
  onSubmit,
}: NewPharmacyFormProps) {
  const [account, setAccount] = useState(EMPTY_ACCOUNT);
  const [shop, setShop] = useState<PharmacyForm>(EMPTY_PHARMACY);
  const [accountErrors, setAccountErrors] = useState<AccountErrors>({});
  const [shopErrors, setShopErrors] = useState<PharmacyErrors>({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const foundAccount = validateAccount(account);
    const foundShop = validatePharmacy(shop, account.phone);
    if (foundShop.phone) foundAccount.phone = foundShop.phone;
    setAccountErrors(foundAccount);
    setShopErrors(foundShop);
    setServerError("");
    if (Object.keys(foundAccount).length || Object.keys(foundShop).length) return;

    setSaving(true);
    try {
      await onSubmit({
        ...toAccountInput(account),
        ...toSettingsInput(shop, account.phone),
        ...toPharmacyInput(shop),
      });
    } catch (err) {
      const error = err as ApiError;
      if (error.code === "EMAIL_TAKEN") setAccountErrors({ email: error.message });
      else if (error.code === "PHONE_TAKEN") setAccountErrors({ phone: error.message });
      else if (error.code === "LICENCE_TAKEN")
        setShopErrors({ drug_licence_number: error.message });
      else setServerError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={cn("grid gap-8", columns === 2 && "lg:grid-cols-2")}
    >
      <fieldset className="flex flex-col gap-5">
        <legend className="text-small text-subtle mb-4 font-semibold tracking-wide uppercase">
          Owner account
        </legend>
        <AccountFields
          idPrefix={idPrefix}
          form={account}
          errors={accountErrors}
          onChange={setAccount}
        />
      </fieldset>
      <fieldset className="flex flex-col gap-5">
        <legend className="text-small text-subtle mb-4 font-semibold tracking-wide uppercase">
          Shop details
        </legend>
        <ShopFields form={shop} errors={shopErrors} onChange={setShop} />
        <HoursFields
          form={shop}
          errors={shopErrors}
          onChange={(key, value) => setShop((s) => ({ ...s, [key]: value }))}
        />
      </fieldset>
      <div className={cn("flex flex-col gap-4", columns === 2 && "lg:col-span-2")}>
        {serverError && (
          <p
            role="alert"
            className="bg-danger-soft text-small flex items-start gap-2 rounded-md p-3"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {serverError}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
