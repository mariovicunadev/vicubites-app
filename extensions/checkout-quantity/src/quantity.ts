export const DEFAULT_MAX = 6;

interface Line {
  lineComponents: unknown[];
  parentRelationship: unknown;
}

/** Bundle lines and their children keep the quantity the kit sets. */
export function canEditLine(line: Line, canUpdateCartLine: boolean): boolean {
  return canUpdateCartLine && line.lineComponents.length === 0 && !line.parentRelationship;
}

/** The most units a buyer can pick: no maximum for a business, the store's limit for everyone else. */
export function maxQuantity(setting: unknown, isBusiness: boolean): number | undefined {
  if (isBusiness) return undefined;
  return typeof setting === "number" && setting > 0 ? setting : DEFAULT_MAX;
}

/** A whole quantity from the field's text, or null when it can't be applied. */
export function parseQuantity(value: string, max: number | undefined): number | null {
  const quantity = Number(value);
  if (!value.trim() || !Number.isInteger(quantity) || quantity < 1) return null;
  return max !== undefined && quantity > max ? null : quantity;
}
