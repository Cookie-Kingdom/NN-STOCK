import { Textarea } from "@/components/atoms/Textarea";
import { FormField } from "@/components/molecules/FormField";
import { addressText } from "@/lib/address";

/**
 * An address in one box of text that grows with its lines, spanning every column of the form
 * grid around it. `value` is the address as stored (`lib/address.ts`); `onChange` gets the text
 * as typed, line breaks kept. One saved in parts (JSON) shows as its one line, and the first
 * edit saves it as text.
 */
export function AddressFields({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  /** A line under the box, e.g. that an empty address prints the one of Settings. */
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FormField wide label={label} hint={hint}>
      <Textarea
        variant="form"
        rows={2}
        className="[field-sizing:content] min-h-19"
        value={addressText(value)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
  );
}
