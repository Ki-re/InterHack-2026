/** Text of a locale string: `*text*` is bold, newlines are dropped, everything else is text. */
export function Rich({ text }: { text: string }) {
  // Splitting on a captured group puts the bold parts at the odd positions.
  const parts = text.replace(/\n/g, "").split(/\*([^*]+)\*/);
  return <>{parts.map((part, index) => (index % 2 ? <b key={index}>{part}</b> : part))}</>;
}
