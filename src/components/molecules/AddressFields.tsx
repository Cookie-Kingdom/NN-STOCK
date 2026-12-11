import type { ReactNode } from "react";
import { Input } from "@/components/atoms/Input";
import { Caption } from "@/components/atoms/Text";
import { FormField } from "@/components/molecules/FormField";
import { addressFields, addressParts, type AddressParts } from "@/lib/address";

/**
 * A Thai address typed in parts (`lib/address.ts`), two to a row, spanning every column of
 * the form grid around it: บ้านเลขที่ · หมู่ที่, หมู่บ้าน / อาคาร · ชั้น / ห้อง, ซอย · ถนน,
 * แขวง / ตำบล · เขต / อำเภอ, จังหวัด · รหัสไปรษณีย์. `value` is the address as stored; `onChange`
 * gets it back as stored (JSON, "" when every part is empty). An address of one line saved
 * before the parts shows under the title until a part is typed, which replaces it.
 */
export function AddressFields({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  /** A line under the title, e.g. that an empty address prints the one of Settings. */
  hint?: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const stored = addressParts(value);
  const parts: AddressParts = stored ?? {};
  const old = stored ? "" : value.trim();
  return (
    <fieldset className="col-span-full m-0 min-w-0 border-0 p-0">
      <legend className="p-0 text-body-sm font-medium">{label}</legend>
      {hint && <Caption className="mt-1 block">{hint}</Caption>}
      {old && (
        <Caption className="mt-1 block">
          ที่อยู่เดิม: {old} (พิมพ์แยกช่องด้านล่างเพื่อแทนที่)
        </Caption>
      )}
      <div className="mt-2 grid grid-cols-2 gap-x-4.5 gap-y-3 max-md:grid-cols-1">
        {addressFields.map((f) => (
          <FormField key={f.key} label={f.label}>
            <Input
              // "tel": a keypad on phones without the thousands commas of a figure (10510, 01234).
              inputMode={f.key === "postcode" ? "tel" : undefined}
              value={parts[f.key] ?? ""}
              onChange={(event) => {
                // As typed (a space at the end too): `addressValue` trims it on the save.
                const next = { ...parts, [f.key]: event.target.value };
                onChange(
                  Object.values(next).some(Boolean) ? JSON.stringify(next) : "",
                );
              }}
            />
          </FormField>
        ))}
      </div>
    </fieldset>
  );
}
