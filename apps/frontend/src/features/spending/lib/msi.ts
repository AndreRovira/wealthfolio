import type { AlternativeAssetHolding } from "@/lib/types";

/** The card an MSI loan bills to: nested for converted charges, flat for loans opted in later. */
export function msiCardId(holding: AlternativeAssetHolding): string | undefined {
  const meta = holding.metadata;
  const nested = (meta?.msi as { cardAccountId?: unknown } | undefined)?.cardAccountId;
  const id = nested ?? meta?.msi_card_account_id;
  return typeof id === "string" ? id : undefined;
}

/** What MSI loans still owe: all of them, or those billed to one card. */
export function msiPending(holdings: AlternativeAssetHolding[], cardId?: string): number {
  return holdings
    .filter((h) => {
      const card = h.kind === "liability" ? msiCardId(h) : undefined;
      return card !== undefined && (cardId === undefined || card === cardId);
    })
    .reduce((sum, h) => sum + Math.max(0, Number(h.marketValue)), 0);
}
