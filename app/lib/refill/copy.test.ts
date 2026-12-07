import { describe, expect, it } from "vitest";

import {
  formatDate,
  formatNumber,
  localeFromAcceptLanguage,
  refillCopy,
  resolveRefillLocale,
  type RefillLocale,
} from "./copy";

/** Every string of a copy object; functions are called with sample arguments. */
function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") {
    const args = [3, 2, 1].slice(0, Math.max(value.length, 1));
    const samples: unknown[][] = [
      args,
      ["a", "b", "c"].slice(0, Math.max(value.length, 1)),
      value.length === 2 ? ["Klaviyo", { sent: 1, alreadySent: 2, optedOut: 3, noEmail: 4, notSubscribed: 6, failed: 5 }] : [{ sent: 1, alreadySent: 2, optedOut: 3, noEmail: 4, notSubscribed: 6, failed: 5 }],
    ];
    for (const sample of samples) {
      try {
        const result = (value as (...a: unknown[]) => unknown)(...sample);
        if (typeof result === "string") return [[path, result]];
      } catch {
        /* try the next sample */
      }
    }
    return [];
  }
  if (Array.isArray(value)) return value.flatMap((item, index) => strings(item, `${path}[${index}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, item]) => (key === "locale" ? [] : strings(item, path ? `${path}.${key}` : key)));
  }
  return [];
}

const BRAND_ALLOWLIST = new Set(["Klaviyo", "Flow", "Refill Radar", "Refill Due"]);
/** Helpers that only join values: identical in both languages. */
const NEUTRAL_PATHS = new Set(["status.line", "preview.daysLeft"]);

describe("resolveRefillLocale", () => {
  it("maps es tags to es and everything else to en", () => {
    for (const tag of ["es", "es-ES", "es-419", "ES_mx"]) expect(resolveRefillLocale(tag)).toBe("es");
    for (const tag of ["en-US", "fr", "", null, undefined, "est"]) expect(resolveRefillLocale(tag)).toBe("en");
  });

  it("reads the first Accept-Language tag", () => {
    expect(localeFromAcceptLanguage("es-ES,es;q=0.9,en;q=0.8")).toBe("es");
    expect(localeFromAcceptLanguage("en-US,es;q=0.5")).toBe("en");
    expect(localeFromAcceptLanguage(null)).toBe("en");
  });
});

describe("formatting", () => {
  it("formats numbers and dates by language, in UTC", () => {
    expect(formatNumber("es", 1234)).toBe("1.234");
    expect(formatNumber("en", 1234)).toBe("1,234");
    expect(formatDate("es", "2026-11-20")).toBe("20 nov 2026");
    expect(formatDate("en", "2026-11-20")).toBe("Nov 20, 2026");
    expect(formatDate("en", new Date("2026-11-20T23:30:00Z"))).toBe("Nov 20, 2026");
  });
});

describe("copy", () => {
  const en = refillCopy("en");
  const es = refillCopy("es");

  it("translates every string except brand names", () => {
    const spanish = new Map(strings(es));
    const same = strings(en).filter(([path, text]) => spanish.get(path) === text && !BRAND_ALLOWLIST.has(text) && !NEUTRAL_PATHS.has(path));
    expect(same).toEqual([]);
    expect(spanish.size).toBe(strings(en).length);
  });

  it("translates every app validation code", () => {
    for (const code of ["invalid_customer", "invalid_species", "not_due"] as const) {
      expect(es.errors[code]).toBeTruthy();
      expect(es.errors[code]).not.toBe(en.errors[code]);
    }
  });

  it("labels days relative to today in both languages", () => {
    expect([en.dueLabel(9), en.dueLabel(1), en.dueLabel(0), en.dueLabel(-4)]).toEqual(["in 9 days", "in 1 day", "today", "4 days ago"]);
    expect([es.dueLabel(9), es.dueLabel(1), es.dueLabel(0), es.dueLabel(-4)]).toEqual(["en 9 días", "en 1 día", "hoy", "hace 4 días"]);
  });

  it("keeps consent and marketing wording out of the Reminders panel", () => {
    const banned = /consent|subscri|suscri|marketing|permission|permiso|legal/i;
    for (const locale of ["en", "es"] as RefillLocale[]) {
      for (const [path, text] of strings(refillCopy(locale).reminders)) {
        expect(text, `${locale} ${path}`).not.toMatch(banned);
      }
    }
  });

  it("states the paths that send, the missing schedule and the opt-out rule", () => {
    expect(en.reminders.when).toHaveLength(4);
    expect(en.reminders.noSchedule).toMatch(/no daily schedule/);
    expect(es.reminders.noSchedule).toMatch(/programación diaria/);
    expect(en.reminders.perRowRule).toMatch(/14 days/);
    expect(es.reminders.perRowRule).toMatch(/14 días/);
    expect(en.reminders.optedOutRule).toContain("Refill Radar sends no reminder for customers who turned reminders off");
    expect(en.reminders.klaviyoFlowNote).toContain("Klaviyo's flow settings (such as re-entry rules or smart sending) decide whether an email follows the event");
  });
});
