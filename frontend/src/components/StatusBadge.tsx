import { STATUS } from "../labels";

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "neutral" };
  return <span className={`badge tone-${s.tone}`}>{s.label}</span>;
}
