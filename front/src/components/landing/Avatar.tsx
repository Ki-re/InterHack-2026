import { useState } from "react";

function initialsOf(name: string): string {
  return name
    .split(/[ -]/)
    .map((word) => word[0] ?? "")
    .slice(0, 2)
    .join("");
}

/** Bundled team portrait with initials fallback when the image fails to load (D528). */
export function Avatar({ name, src }: { name: string; src: string }) {
  const [failed, setFailed] = useState(false);

  return (
    <span className="av">
      <i aria-hidden="true">{initialsOf(name)}</i>
      {!failed && (
        <img
          src={src}
          alt=""
          width={56}
          height={56}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
