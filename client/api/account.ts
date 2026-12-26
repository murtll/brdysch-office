import type { CurrencyCode, Theme, UserPublic } from "@shared/types";
import { api } from "./client";

export async function updateAccountTheme(theme: Theme): Promise<UserPublic> {
  const res = await api.patch<{ user: UserPublic }>("/account/theme", { theme });
  return res.user;
}

export async function updateAccountCurrency(currency: CurrencyCode): Promise<UserPublic> {
  const res = await api.patch<{ user: UserPublic }>("/account/currency", { currency });
  return res.user;
}

export async function updateAccountTimezone(timezone: string): Promise<UserPublic> {
  const res = await api.patch<{ user: UserPublic }>("/account/timezone", { timezone });
  return res.user;
}

export async function updateAccountDefaultRate(defaultRateCents: number): Promise<UserPublic> {
  const res = await api.patch<{ user: UserPublic }>("/account/default-rate", { defaultRateCents });
  return res.user;
}
