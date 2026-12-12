import { statusLabel } from "../labels";

/** A coloured label for a case status (string) or an on-chain credential status (0..5). */
export function StatusBadge({ status }: { status: string | number }) {
  const { label, tone } = statusLabel(status);
  return <span className={`badge tone-${tone}`}>{label}</span>;
}
