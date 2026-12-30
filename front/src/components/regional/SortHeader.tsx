import type { ReactNode } from "react";

import { Icon } from "@/components/ui/icon";

type SortHeaderProps<K extends string> = {
  colKey: K;
  label: ReactNode;
  active: boolean;
  asc: boolean;
  className?: string;
  onSort: (key: K) => void;
};

/** Sortable `<th scope="col">` button; sets `aria-sort` only on the active column (D606). */
export function SortHeader<K extends string>({
  colKey,
  label,
  active,
  asc,
  className,
  onSort,
}: SortHeaderProps<K>) {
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
