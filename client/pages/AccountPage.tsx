import { CURRENCIES } from "@shared/constants";
import type { CurrencyCode, Theme } from "@shared/types";
import { ArrowLeft, ExternalLink, Moon, Sun } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { updateAccountCurrency, updateAccountTheme, updateAccountTimezone } from "@/api/account";
import { describeApiError } from "@/api/client";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Field, Select } from "@/components/Field";
import { browserTimeZone } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { useUiStore } from "@/store/uiStore";

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-md border border-line bg-surface p-5 shadow-xs">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      <p className="mt-0.5 text-[12px] text-ink-muted">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const COMMON_TIMEZONES = Array.from(
  new Set([
    browserTimeZone(),
    "UTC",
    "Europe/Moscow",
    "Europe/Minsk",
    "Europe/London",
    "Europe/Berlin",
    "Asia/Almaty",
    "Asia/Tbilisi",
    "Asia/Yerevan",
    "Asia/Dubai",
    "America/New_York",
    "America/Los_Angeles",
  ]),
);

export function AccountPage() {
  const user = useAuthStore((s) => s.user);
  const idUrl = useAuthStore((s) => s.idUrl);
  const setUser = useAuthStore((s) => s.setUser);
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const pushToast = useUiStore((s) => s.pushToast);

  const [currency, setCurrency] = useState<CurrencyCode>(user?.currency ?? "RUB");
  const [timezone, setTimezone] = useState(user?.timezone ?? "UTC");
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);

  if (!user) return null;

  const chooseTheme = async (next: Theme) => {
    const previous = theme;
    setTheme(next);
    try {
      const updated = await updateAccountTheme(next);
      setUser(updated);
    } catch (err) {
      setTheme(previous);
      pushToast({ message: describeApiError(err), tone: "error" });
    }
  };

  const savePreferences = async (nextCurrency: CurrencyCode, nextTimezone: string) => {
    setPrefsBusy(true);
    setPrefsNotice(null);
    try {
      let updated = user;
      if (nextCurrency !== user.currency) {
        updated = await updateAccountCurrency(nextCurrency);
      }
      if (nextTimezone !== updated.timezone) {
        updated = await updateAccountTimezone(nextTimezone);
      }
      setUser(updated);
      setPrefsNotice("Preferences saved.");
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    } finally {
      setPrefsBusy(false);
    }
  };

  const idAccountHref = idUrl
    ? `${idUrl}/account?back=${encodeURIComponent(window.location.href)}`
    : "/account";

  return (
    <main className="min-h-full bg-surface-sunken pb-12">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center gap-3 px-5">
          <Link
            to="/schedule"
            aria-label="Back to schedule"
            className="flex h-8 w-8 items-center justify-center rounded-sm text-ink-soft hover:bg-surface-muted"
          >
            <ArrowLeft size={16} />
          </Link>
          <h1 className="text-[15px] font-semibold text-ink">Office settings</h1>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-5 py-6">
        <Section
          title="Brdysch ID"
          description="Your name, avatar, email, and password are managed in Brdysch ID."
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} src={user.avatarUrl} colorKey={user.id} size="md" />
              <div>
                <div className="text-sm font-medium text-ink">{user.name}</div>
                <div className="text-[12px] text-ink-muted">{user.email}</div>
              </div>
            </div>
            {idUrl ? (
              <a
                href={idAccountHref}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-line bg-surface px-3 text-[13px] font-medium text-ink-soft hover:bg-surface-muted"
              >
                Manage Brdysch ID
                <ExternalLink size={13} />
              </a>
            ) : null}
          </div>
        </Section>

        <Section title="Currency & timezone" description="Used for student balances, lesson rates, and calendar times.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Currency" htmlFor="account-currency">
              <Select
                id="account-currency"
                value={currency}
                disabled={prefsBusy}
                onChange={(e) => {
                  const val = e.target.value as CurrencyCode;
                  setCurrency(val);
                  void savePreferences(val, timezone);
                }}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Timezone" htmlFor="account-timezone">
              <Select
                id="account-timezone"
                value={timezone}
                disabled={prefsBusy}
                onChange={(e) => {
                  const val = e.target.value;
                  setTimezone(val);
                  void savePreferences(currency, val);
                }}
              >
                {COMMON_TIMEZONES.includes(timezone) ? null : <option value={timezone}>{timezone}</option>}
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {prefsNotice ? <p className="mt-2 text-[12px] text-success">{prefsNotice}</p> : null}
        </Section>

        <Section title="Appearance" description="Light or dark interface synced across Brdysch and Brdysch Office.">
          <div className="flex gap-2">
            <Button
              size="sm"
              icon={<Sun size={14} />}
              variant={theme === "light" ? "primary" : "secondary"}
              onClick={() => void chooseTheme("light")}
            >
              Light
            </Button>
            <Button
              size="sm"
              icon={<Moon size={14} />}
              variant={theme === "dark" ? "primary" : "secondary"}
              onClick={() => void chooseTheme("dark")}
            >
              Dark
            </Button>
          </div>
        </Section>
      </div>
    </main>
  );
}
