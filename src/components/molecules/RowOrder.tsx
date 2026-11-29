import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";

/** The index of the nearest row of `rows` from `at` in the direction `step` that is not
 *  deleted (`removed`), or -1 when there is none: where a row moves to, past deleted rows. */
export function nextLive(
  rows: { removed?: unknown }[],
  at: number,
  step: -1 | 1,
) {
  for (let i = at + step; i >= 0 && i < rows.length; i += step)
    if (!rows[i].removed) return i;
  return -1;
}

/** 「เลื่อนขึ้น」/「เลื่อนลง」 of a list row, as two icon buttons named after the row. The
 *  first row has no 「ขึ้น」, the last no 「ลง」. */
export function MoveButtons({
  name,
  up,
  down,
  disabled,
  onMove,
}: {
  name: string;
  /** The row can go up (it is not the first) / down (not the last). */
  up: boolean;
  down: boolean;
  disabled?: boolean;
  onMove: (step: -1 | 1) => void;
}) {
  return (
    <span className="inline-flex">
      <IconButton
        size="sm"
        label={`เลื่อน ${name} ขึ้น`}
        icon={<ChevronUp size={16} aria-hidden />}
        disabled={disabled || !up}
        onClick={() => onMove(-1)}
      />
      <IconButton
        size="sm"
        label={`เลื่อน ${name} ลง`}
        icon={<ChevronDown size={16} aria-hidden />}
        disabled={disabled || !down}
        onClick={() => onMove(1)}
      />
    </span>
  );
}

/** 「แสดงรายการที่ลบ (n)」/「ซ่อนรายการที่ลบ」 under a list; nothing when none was deleted. */
export function RemovedToggle({
  count,
  shown,
  onToggle,
}: {
  count: number;
  shown: boolean;
  onToggle: () => void;
}) {
  return count ? (
    <Button
      variant="link"
      aria-pressed={shown}
      className="min-h-11"
      onClick={onToggle}
    >
      {shown ? "ซ่อนรายการที่ลบ" : `แสดงรายการที่ลบ (${count})`}
    </Button>
  ) : null;
}

/** 「กู้คืน」 of a deleted row. */
export const RestoreButton = ({
  name,
  disabled,
  onRestore,
}: {
  name: string;
  disabled?: boolean;
  onRestore: () => void;
}) => (
  <Button
    variant="link"
    className="min-h-11 px-2 text-label"
    aria-label={`กู้คืน ${name}`}
    disabled={disabled}
    onClick={onRestore}
  >
    กู้คืน
  </Button>
);
