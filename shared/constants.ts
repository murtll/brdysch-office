import type { CurrencyCode, RecurrenceKind, StudentColor } from "./types";

export const DEFAULT_TIMEZONE = "UTC";
export const DEFAULT_CURRENCY: CurrencyCode = "RUB";

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: "RUB", symbol: "₽", label: "Russian Ruble (₽)" },
  { code: "USD", symbol: "$", label: "US Dollar ($)" },
  { code: "EUR", symbol: "€", label: "Euro (€)" },
  { code: "GBP", symbol: "£", label: "British Pound (£)" },
  { code: "KZT", symbol: "₸", label: "Kazakhstani Tenge (₸)" },
  { code: "BYN", symbol: "Br", label: "Belarusian Ruble (Br)" },
];

export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  RUB: "₽",
  USD: "$",
  EUR: "€",
  GBP: "£",
  KZT: "₸",
  BYN: "Br",
};

export const STUDENT_COLORS: StudentColor[] = [
  "blue",
  "emerald",
  "amber",
  "violet",
  "rose",
  "teal",
  "slate",
];

export const STUDENT_COLOR_META: Record<
  StudentColor,
  { label: string; dot: string; softBg: string; border: string; text: string }
> = {
  blue: {
    label: "Blue",
    dot: "#2563eb",
    softBg: "rgba(37, 99, 235, 0.10)",
    border: "rgba(37, 99, 235, 0.35)",
    text: "#1d4ed8",
  },
  emerald: {
    label: "Green",
    dot: "#16a34a",
    softBg: "rgba(22, 163, 74, 0.10)",
    border: "rgba(22, 163, 74, 0.35)",
    text: "#15803d",
  },
  amber: {
    label: "Amber",
    dot: "#d97706",
    softBg: "rgba(217, 119, 6, 0.11)",
    border: "rgba(217, 119, 6, 0.35)",
    text: "#b45309",
  },
  violet: {
    label: "Violet",
    dot: "#7c3aed",
    softBg: "rgba(124, 58, 237, 0.10)",
    border: "rgba(124, 58, 237, 0.35)",
    text: "#6d28d9",
  },
  rose: {
    label: "Rose",
    dot: "#e11d48",
    softBg: "rgba(225, 29, 72, 0.10)",
    border: "rgba(225, 29, 72, 0.35)",
    text: "#be123c",
  },
  teal: {
    label: "Teal",
    dot: "#0d9488",
    softBg: "rgba(13, 148, 136, 0.10)",
    border: "rgba(13, 148, 136, 0.35)",
    text: "#0f766e",
  },
  slate: {
    label: "Slate",
    dot: "#475569",
    softBg: "rgba(71, 85, 105, 0.10)",
    border: "rgba(71, 85, 105, 0.35)",
    text: "#334155",
  },
};

export const RECURRENCE_LABELS: Record<RecurrenceKind, string> = {
  none: "Does not repeat",
  daily: "Every day",
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every month",
};

export const MIN_LESSON_DURATION_MIN = 15;
export const MAX_LESSON_DURATION_MIN = 480;
export const DEFAULT_LESSON_DURATION_MIN = 60;
export const MAX_MONEY_CENTS = 100_000_000_00; // 100M units
export const MAX_OCCURRENCES_EXPANSION = 5000;
