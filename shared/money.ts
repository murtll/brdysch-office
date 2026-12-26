import { CURRENCY_SYMBOL, MAX_MONEY_CENTS } from "./constants";
import type { CurrencyCode } from "./types";

/**
 * Parses a human-entered decimal money string (e.g. "1500", "1500.50", "-200,5") into integer minor units (cents/kopecks).
 * Returns null if the string is invalid or exceeds MAX_MONEY_CENTS.
 */
export function parseMoneyToCents(raw: string, opts: { allowNegative?: boolean } = {}): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (cleaned === "" || cleaned === "-" || cleaned === "+") return null;
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  if (negative && !opts.allowNegative) return null;
  const unsigned = cleaned.replace(/^[+-]/, "");
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");
  const whole = Number(wholePart);
  const frac = Number(fracPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) return null;
  const total = whole * 100 + frac;
  if (total > MAX_MONEY_CENTS) return null;
  return negative ? -total : total;
}

/** Formats minor units into editable decimal string (without currency symbol or spaces). */
export function centsToInputValue(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, "0")}`;
}

/** Formats minor units with space thousands separators and currency symbol, omitting `.00` when whole. */
export function formatMoney(
  cents: number,
  currency: CurrencyCode = "RUB",
  opts: { signed?: boolean } = {},
): string {
  const rounded = Math.round(cents);
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  const numStr = frac === 0 ? wholeFormatted : `${wholeFormatted}.${String(frac).padStart(2, "0")}`;
  const sign = rounded < 0 ? "-" : opts.signed && rounded > 0 ? "+" : "";
  const symbol = CURRENCY_SYMBOL[currency];
  if (currency === "USD" || currency === "GBP") {
    return `${sign}${symbol}${numStr}`;
  }
  return `${sign}${numStr}\u00A0${symbol}`;
}

/** Calculates lesson price in minor units from an hourly rate and duration in minutes. */
export function calcLessonPriceCents(hourlyRateCents: number, durationMin: number): number {
  if (!Number.isFinite(hourlyRateCents) || !Number.isFinite(durationMin) || hourlyRateCents <= 0 || durationMin <= 0) {
    return 0;
  }
  return Math.round((hourlyRateCents * durationMin) / 60);
}
