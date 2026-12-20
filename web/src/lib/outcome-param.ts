/**
 * Reads `?outcome=<index>` from a market link: the position in the market's own on-chain outcome list
 * (`wrappedTokens`), not the order on screen. Anything else returns undefined.
 */
export function parseOutcomeParam(value: string | null, outcomesCount: number): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const index = Number(value);
  return index < outcomesCount ? index : undefined;
}
