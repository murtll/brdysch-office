import { Link } from "react-router-dom";

const MARK_MASK = {
  maskImage: "url(/favicon.svg)",
  WebkitMaskImage: "url(/favicon.svg)",
  maskRepeat: "no-repeat",
  WebkitMaskRepeat: "no-repeat",
  maskPosition: "center",
  WebkitMaskPosition: "center",
  maskSize: "contain",
  WebkitMaskSize: "contain",
} as const;

export function Brand() {
  return (
    <Link
      to="/schedule"
      aria-label="Brdysch Office — home"
      className="inline-flex shrink-0 items-center gap-2 rounded-sm text-ink hover:opacity-80"
    >
      <span aria-hidden className="block h-[22px] w-[40px] bg-current" style={MARK_MASK} />
      <span className="font-brand text-[20px] font-light leading-none tracking-[0.04em]">Office</span>
    </Link>
  );
}

export function BrandCorner() {
  return (
    <div className="absolute left-5 top-5">
      <Brand />
    </div>
  );
}
