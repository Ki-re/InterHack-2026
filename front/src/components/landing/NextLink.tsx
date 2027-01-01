import { Icon } from "@/components/ui/icon";

const TARGET_HASH = ["#landing-2", "#landing-3", "#landing-4"] as const;

/** Bottom-left section jump link (`next()` in D498). */
export function NextLink({
  index,
  label,
  onSelect,
}: {
  index: 0 | 1 | 2;
  label: string;
  onSelect: (targetIndex: number) => void;
}) {
  return (
    <a
      className="next"
      href={TARGET_HASH[index]}
      onClick={(event) => {
        event.preventDefault();
        onSelect(index + 1);
      }}
    >
      {label}
      <Icon name="chev" />
    </a>
  );
}
