import { Icon } from "@/components/ui/icon";
import type { SortKey } from "@/pages/Regional";

type SortHeaderProps = {
  colKey: SortKey;
  label: string;
  active: boolean;
  asc: boolean;
  className?: string;
  onSort: (key: SortKey) => void;
};

/** Sortable `<th scope="col">` button; sets `aria-sort` only on the active column (D606). */
export function SortHeader({ colKey, label, active, asc, className, onSort }: SortHeaderProps) {
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (asc ? "ascending" : "descending") : undefined}
    >
      <button type="button" id={`s-${colKey}`} onClick={() => onSort(colKey)}>
        {label}
        {active ? <Icon name="chev" /> : <Icon name="sort" className="so" />}
      </button>
    </th>
  );
}
