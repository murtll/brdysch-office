import { describe, expect, it } from "vitest";
import { calcLessonPriceCents, centsToInputValue, formatMoney, parseMoneyToCents } from "./money";

describe("money helpers", () => {
  it("parses valid decimal and whole amounts into cents", () => {
    expect(parseMoneyToCents("1500")).toBe(150000);
    expect(parseMoneyToCents("1 500")).toBe(150000);
    expect(parseMoneyToCents("1500.5")).toBe(150050);
    expect(parseMoneyToCents("1500,25")).toBe(150025);
    expect(parseMoneyToCents("0")).toBe(0);
    expect(parseMoneyToCents("-250.50", { allowNegative: true })).toBe(-25050);
    expect(parseMoneyToCents("-250.50")).toBeNull();
    expect(parseMoneyToCents("12.345")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
  });

  it("formats cents with currency symbols and omits .00 for whole units", () => {
    expect(formatMoney(150000, "RUB")).toBe("1\u00A0500\u00A0₽");
    expect(formatMoney(150050, "RUB")).toBe("1\u00A0500.50\u00A0₽");
    expect(formatMoney(-50000, "USD")).toBe("-$500");
    expect(formatMoney(50000, "USD", { signed: true })).toBe("+$500");
    expect(centsToInputValue(150000)).toBe("1500");
    expect(centsToInputValue(150005)).toBe("1500.05");
  });

  it("calculates lesson price proportionally from hourly rate and duration", () => {
    expect(calcLessonPriceCents(150000, 60)).toBe(150000);
    expect(calcLessonPriceCents(150000, 90)).toBe(225000);
    expect(calcLessonPriceCents(150000, 45)).toBe(112500);
    expect(calcLessonPriceCents(150000, 30)).toBe(75000);
    expect(calcLessonPriceCents(100000, 40)).toBe(66667);
    expect(calcLessonPriceCents(0, 60)).toBe(0);
    expect(calcLessonPriceCents(150000, 0)).toBe(0);
  });
});
