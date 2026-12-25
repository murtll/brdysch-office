import { clsx } from "clsx";
import { useEffect, useState } from "react";
import { initials } from "@/lib/format";

const PALETTE = [
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#0d9488",
  "#475569",
] as const;

function colorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length] ?? "#2563eb";
}

export interface AvatarProps {
  name: string;
  colorKey?: string;
  src?: string | null;
  colorHex?: string;
  size?: "xs" | "sm" | "md";
  className?: string;
}

const SIZE_CLASS = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-7 w-7 text-[11px]",
  md: "h-9 w-9 text-[13px]",
} as const;

export function Avatar({ name, colorKey, src, colorHex, size = "sm", className }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (src && !failed) {
    return (
      <span
        title={name}
        className={clsx(
          "inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-pill bg-surface-muted",
          SIZE_CLASS[size],
          className,
        )}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }
  return (
    <span
      title={name}
      className={clsx(
        "inline-flex shrink-0 select-none items-center justify-center rounded-pill font-semibold text-white",
        SIZE_CLASS[size],
        className,
      )}
      style={{ backgroundColor: colorHex ?? colorFor(colorKey ?? name) }}
    >
      {initials(name)}
    </span>
  );
}
