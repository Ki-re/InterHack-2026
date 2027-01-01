// The design's own icon paths (not lucide: the shapes differ). Styled by `.i` in styles/design.css.
const paths = {
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0" />,
  mic: (
    <>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4" />
    </>
  ),
  x: <path d="M18 6 6 18M6 6l12 12" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  sort: <path d="m8 9.500 4-4 4 4M8 14.500l4 4 4-4" />,
  chev: <path d="m9 6 6 6-6 6" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  play: <path d="M7 4v16l13-8z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1" />,
  check: <path d="m5 12 5 5L20 7" />,
  warn: <path d="M12 3 2 20h20zM12 10v4M12 17.2v.1" />,
  crit: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.4v.1" />
    </>
  ),
  award: (
    <>
      <circle cx="12" cy="8" r="6" />
      <path d="M8.5 13 7 22l5-3 5 3-1.500-9" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  pause: <path d="M8 5v14M16 5v14" />,
  send: <path d="m3 11 18-8-8 18-2-8z" />,
  vol: <path d="M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11" />,
  mute: <path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6" />,
  back: <path d="m15 6-6 6 6 6" />,
  retry: <path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5" />,
};

export type IconName = keyof typeof paths;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ? `i ${className}` : "i"} viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
