import { Button } from "@/components/ui/button";

export type SuggestionItem = { index: number; label: string };

type SuggestionsProps = {
  items: readonly SuggestionItem[];
  onPick: (index: number) => void;
};

/** Unasked suggested questions shown below the chat messages (D473). */
export function Suggestions({ items, onPick }: SuggestionsProps) {
  if (items.length === 0) return null;

  return (
    <div className="sug">
      {items.map(({ index, label }) => (
        <Button key={index} type="button" variant="secondary" onClick={() => onPick(index)}>
          {label}
        </Button>
      ))}
    </div>
  );
}
