import type { PortfolioPosition, SupportedChain } from "@seer-pm/sdk";
import {
  MarketTypes,
  getMarketStatus,
  getMarketType,
  getQuestionParts,
  getRedeemedPrice,
  isParentBranchLost,
} from "@seer-pm/sdk/market";
import { getCollateralByIndex } from "@seer-pm/sdk/market-pools";
import type { Market } from "@seer-pm/sdk/market-types";
import { MarketStatus } from "@seer-pm/sdk/market-types";
import { type Address, formatUnits } from "viem";
import {
  type LiquidityBalancesByOwner,
  type LpTokenHolding,
  getWalletsLiquidityBalances,
  preloadWalletLiquidityLegs,
  repriceLiquidityLegs,
  tokensFromLiquidityLegs,
} from "./marketLiquidityHolders";
import { outcomePriceTokensForChain } from "./marketMtmRefresh";
import { loadMarketsWithAncestors, marketsWithLocalAncestors, pricedMarketsRootFirst } from "./marketParentChain";
import { getMarketsMappings, searchAllMarkets } from "./markets";
import { getCurrentOutcomePrices } from "./onchainOutcomePrices";
import { type OutcomePriceToken, settledPayoutRatios } from "./outcomePrices";
import { positionTotalBalance } from "./portfolioValuation";
import { fetchTokenBalances } from "./seerIndexerPortfolio";
import { getTokenDecimalsList } from "./tokenDecimals";

/**
 * Rows worth pricing. A zero balance is worth nothing whatever the price, and a settled-worthless
 * row is worth nothing whatever the pool says — neither needs a pool read, and skipping them keeps
 * the batch proportional to what the wallet can still realise. `enrichPositionsWithTokenValues`
 * gives anything left out a price of 0, which for both cases is the answer.
 */
function pricedPositions(positions: PortfolioPosition[]): PortfolioPosition[] {
  return positions.filter((position) => positionTotalBalance(position) > 0 && !position.isWorthless);
}

function enrichPositionsWithTokenValues(
  positions: PortfolioPosition[],
  tokenIdToCurrentPrice: Record<string, number>,
): PortfolioPosition[] {
  return positions.map((position) => {
    // No `redeemedPrice ||` fallback: settled payouts are already folded into the price map, and
    // the `||` would read a settled 0 as "unknown" and resurrect a worthless position at its stale
    // pool mid. `redeemedPrice` stays on the row for the UI's "Redeem price" tooltip.
    const tokenPrice = tokenIdToCurrentPrice[position.tokenId.toLowerCase()] ?? 0;
    const tokenValue = tokenPrice * positionTotalBalance(position);
    return {
      ...position,
      tokenPrice,
      tokenValue,
    };
  });
}

/**
 * Pricing inputs for `positions`: their markets and every ancestor, as a root-first token list.
 *
 * A conditional outcome only ever trades against its parent's outcome token, so the parent's tokens
 * must be in the same batch and must come first — the contract `outcomePriceTokensForChain` and
 * `mapOutcomePrices` document. Markets resolved from a wallet's holdings never satisfy it on their
 * own: splitting consumed the wallet's parent tokens, so the parent market is not in the list, and
 * `mapOutcomePrices` would then store the price *relative to the parent outcome* as if it were an
 * absolute collateral price. That is how a dead conditional was worth $0.83.
 *
 * Exported because the historical side has to be given the **same** batch: current and reference
 * prices that disagree about what a conditional is quoted against do not cancel, they produce a
 * delta out of nothing. `pool` is whatever markets the caller already holds; only the rest is
 * queried, so a caller valuing several wallets against one market list pays for it once.
 *
 * Positions are taken as given — filter by balance first if that is what you want priced. The
 * historical path deliberately does not: a token at zero today can have been held at the reference.
 */
export async function outcomePriceInputsForPositions(
  positions: PortfolioPosition[],
  chainId: SupportedChain,
  pool: Market[] = [],
): Promise<{ tokens: OutcomePriceToken[]; markets: Market[] }> {
  if (positions.length === 0) {
    return { tokens: [], markets: [] };
  }

  const known = new Set(pool.map((market) => market.id.toLowerCase()));
  const missing = [
    ...new Set(positions.map((position) => position.marketId.toLowerCase()).filter((id) => !known.has(id))),
  ];
  const seed = marketsWithLocalAncestors(
    positions.map((position) => position.marketId),
    pool,
  );
  if (missing.length > 0) {
    const { markets } = await searchAllMarkets({ chainIds: [chainId], marketIds: missing });
    seed.push(...markets);
  }

  const markets = await loadMarketsWithAncestors(seed, chainId);
  return { tokens: outcomePriceTokensForChain(pricedMarketsRootFirst(markets)), markets };
}

/** Current price per held token, chained through each market's parents. */
async function currentPricesForPositions(
  positions: PortfolioPosition[],
  chainId: SupportedChain,
  pricingPool: Market[],
): Promise<Record<string, number>> {
  const priced = pricedPositions(positions);
  if (priced.length === 0) {
    return {};
  }

  const { tokens, markets } = await outcomePriceInputsForPositions(priced, chainId, pricingPool);
  return getCurrentOutcomePrices(tokens, chainId, settledPayoutRatios(markets));
}

/**
 * Builds portfolio positions from pre-resolved tokens, balances, and markets (caller loads markets).
 */
export async function buildPortfolioPositionsCore(
  chainId: SupportedChain,
  allTokensIds: Address[],
  balances: bigint[],
  markets: Market[],
  includeZeroBalances: boolean,
  pricingPool: Market[] = markets,
  lpBalances: Map<string, LpTokenHolding> = new Map(),
): Promise<PortfolioPosition[]> {
  if (allTokensIds.length === 0 || markets.length === 0) {
    return [];
  }

  if (allTokensIds.length !== balances.length) {
    throw new Error("buildPortfolioPositionsCore: tokens and balances length mismatch");
  }

  const tokenDecimals = getTokenDecimalsList(chainId, allTokensIds);

  const { tokenToMarket } = getMarketsMappings(markets);

  // The parent chain of every market these tokens belong to, resolved once. `markets` cannot supply
  // it: that list comes from the wallet's own tokens, and splitting consumed the parent tokens it
  // would have needed to include the parent. Both the prices below and the "conditional on X" label
  // on each row depend on having it.
  const heldMarkets = [
    ...new Map(
      allTokensIds
        .map((token) => tokenToMarket[token]?.market)
        .filter(Boolean)
        .map((market) => [market.id, market]),
    ).values(),
  ];
  const chainMarkets = await loadMarketsWithAncestors(
    marketsWithLocalAncestors(
      heldMarkets.map((market) => market.id),
      [...heldMarkets, ...pricingPool],
    ),
    chainId,
  );
  const { marketIdToMarket } = getMarketsMappings(chainMarkets);

  const positions = balances.reduce((acumm, balance, index) => {
    const lpHolding = lpBalances.get(allTokensIds[index].toLowerCase());
    const rawLpBalance = lpHolding?.amount ?? 0n;
    if (!includeZeroBalances && balance <= 0n && rawLpBalance <= 0n && !lpHolding?.legs.length) {
      return acumm;
    }

    if (!tokenToMarket[allTokensIds[index]]) {
      console.log("Missing market for token", allTokensIds[index]);
      return acumm;
    }

    const { market, tokenIndex } = tokenToMarket[allTokensIds[index]];
    const parentMarket = marketIdToMarket[market.parentMarket.id];
    const outcomeIndex = market.wrappedTokens.indexOf(allTokensIds[index]);
    const isInvalidOutcome = market.type === "Generic" && outcomeIndex === market.wrappedTokens.length - 1;
    const marketType = getMarketType(market);
    const marketStatus = getMarketStatus(market);

    // Two ways for a position to be permanently dead, and neither depends on the other: the parent
    // settled on a different branch (whatever state this market is in — gating that on CLOSED, as
    // this once did, left an open conditional of a long-decided parent carrying its full pool
    // value), or this market itself closed on a different outcome.
    //
    // Marked, not dropped. Dropping is what the positions endpoint wants, but it is wrong this
    // early: `computePositionsAtStartByPeriod` rebuilds each window's opening positions from the
    // current ones, so a row removed here is removed from `valueStart` as well as `valueEnd`, and
    // the loss cancels itself out instead of being booked in the window where it happened.
    const isWorthless =
      isParentBranchLost(market) ||
      (marketStatus === MarketStatus.CLOSED && !(market.payoutReported && market.payoutNumerators[tokenIndex] > 0n));

    const parts = getQuestionParts(market.marketName, marketType);
    const marketName =
      marketType === MarketTypes.MULTI_SCALAR && parts
        ? `${parts?.questionStart} ${market.outcomes[outcomeIndex]} ${parts?.questionEnd}`.trim()
        : market.marketName;
    const tokenBalance = Number(formatUnits(balance, Number(tokenDecimals[index])));
    const lpTokenBalance = Number(formatUnits(rawLpBalance, Number(tokenDecimals[index])));
    if (balance > 0n && tokenBalance < 0.00001 && lpTokenBalance <= 0) {
      return acumm;
    }
    acumm.push({
      marketId: market.id,
      tokenIndex,
      tokenId: allTokensIds[index],
      tokenBalance,
      rawBalance: balance.toString(),
      lpTokenBalance,
      rawLpBalance: rawLpBalance.toString(),
      lpLegs: lpHolding?.legs,
      marketName,
      marketStatus,
      marketFinalizeTs: market.finalizeTs,
      outcome: market.outcomes[outcomeIndex],
      chainId,
      collateralToken: getCollateralByIndex(market, tokenIndex),
      parentMarketName: parentMarket?.marketName,
      parentMarketId: parentMarket?.id,
      parentOutcome: parentMarket ? parentMarket.outcomes[Number(market.parentOutcome)] : undefined,
      redeemedPrice: getRedeemedPrice(market, tokenIndex),
      tokenPrice: 0,
      tokenValue: 0,
      outcomeImage: market.images?.outcomes?.[outcomeIndex],
      isInvalidOutcome,
      isWorthless,
    });
    return acumm;
  }, [] as PortfolioPosition[]);

  const currentPrices = await currentPricesForPositions(positions, chainId, chainMarkets);
  return enrichPositionsWithTokenValues(positions, currentPrices);
}

/**
 * Re-price cached positions (DEX prices change even when balances do not).
 *
 * Reloads the markets behind the cached rows rather than pricing the rows alone: a cached
 * `PortfolioPosition` carries no payout data, so without them a conditional cannot be chained to
 * its parent and a branch that died since the blob was written would keep being served at its old
 * price for the rest of the TTL. One query per chain buys a cache hit that self-corrects.
 */
export async function repricePortfolioPositions(positions: PortfolioPosition[]): Promise<PortfolioPosition[]> {
  if (positions.length === 0) return positions;

  const byChain = new Map<SupportedChain, PortfolioPosition[]>();
  for (const position of positions) {
    const list = byChain.get(position.chainId) ?? [];
    list.push(position);
    byChain.set(position.chainId, list);
  }

  const priced = await Promise.all(
    [...byChain.entries()].map(async ([chainId, subset]) => {
      const marketIds = [...new Set(subset.map((position) => position.marketId.toLowerCase()))];
      const { markets } = await searchAllMarkets({ chainIds: [chainId], marketIds });
      const deadMarketIds = new Set(markets.filter(isParentBranchLost).map((market) => market.id.toLowerCase()));
      // Re-derived rather than trusted: a parent that settled after the blob was written leaves the
      // cached flag stale, and this is the only place the cache hit sees market data at all.
      const refreshed = subset.map((position) =>
        deadMarketIds.has(position.marketId.toLowerCase()) ? { ...position, isWorthless: true } : position,
      );

      // Re-derived before pricing: the stored LP amount is a function of the pool price, which moves
      // without any transfer touching this wallet, so the freshness probe cannot invalidate it.
      const withLiquidity = await repriceLiquidityLegs(chainId, refreshed).catch((e) => {
        console.warn("repricePortfolioPositions: liquidity legs", e);
        return refreshed;
      });

      const prices = await currentPricesForPositions(withLiquidity, chainId, markets);
      return enrichPositionsWithTokenValues(withLiquidity, prices);
    }),
  );
  return priced.flat();
}

/**
 * Positions from indexer balances: intersection of market wrappedTokens with `relevantTokens` ∪ holdings keys.
 *
 * `lpBalances` adds what the wallet holds of each token through AMM positions (`lpTokenBalance`),
 * and its tokens join the row set: an outcome held only through a pool is still a position.
 */
export async function buildPortfolioPositionsFromBalances(
  chainId: SupportedChain,
  markets: Market[],
  relevantTokens: Address[],
  holdings: Map<string, bigint>,
  lpBalances: Map<string, LpTokenHolding> = new Map(),
): Promise<PortfolioPosition[]> {
  const relevant = new Set<string>([
    ...relevantTokens.map((t) => t.toLowerCase()),
    ...holdings.keys(),
    ...lpBalances.keys(),
  ]);
  const allTokenIds = [
    ...new Set(
      markets
        .flatMap((m) => (m.wrappedTokens ?? []).map((w) => String(w).toLowerCase()))
        .filter((t) => relevant.has(t)),
    ),
  ] as Address[];
  const balances = allTokenIds.map((t) => holdings.get(t.toLowerCase()) ?? 0n);

  return buildPortfolioPositionsCore(chainId, allTokenIds, balances, markets, true, markets, lpBalances);
}

/**
 * Current portfolio UI for a whole wallet set — the account and the TradeExecutors it owns.
 *
 * One row per `(token, wallet)`, never summed per token. The rows carry `sourceWallet` so the UI can
 * say which holdings sit in an executor and are therefore not redeemable from the EOA, and value is
 * linear in balance, so leaving them separate sums to exactly the same total.
 *
 * `searchAllMarkets` runs once over the union of the wallets' tokens rather than once per wallet: it
 * is the expensive half of this function, and the wallets of one owner overlap heavily by nature.
 */
export async function buildCurrentPortfolioPositionsForWallets(
  wallets: Address[],
  chainId: SupportedChain,
  collateralProfile: string,
): Promise<PortfolioPosition[]> {
  // Fetched together because neither depends on the other, and the LP source is owner-keyed: it
  // needs no market list, so it no longer has to queue behind one.
  const [holdingsPerWallet, preloadedLegs] = await Promise.all([
    Promise.all(wallets.map(async (wallet) => ({ wallet, holdings: await fetchTokenBalances(wallet, chainId) }))),
    preloadWalletLiquidityLegs(chainId, wallets).catch((e) => {
      console.warn("buildCurrentPortfolioPositionsForWallets: liquidity legs", e);
      return null;
    }),
  ]);

  // Balance rows come back including zeros (`fetchTokenBalances` says so), and a zero row is worth
  // nothing at any price. Filtering here keeps `searchAllMarkets` and every market expansion below
  // proportional to what the wallets still hold rather than to everything they ever touched.
  const perWallet = holdingsPerWallet.map(({ wallet, holdings }) => ({
    wallet,
    tokens: [...holdings.entries()].filter(([, balance]) => balance > 0n).map(([token]) => token as Address),
    holdings,
  }));

  // Liquidity-only outcome tokens join the lookup: a wallet whose whole position sits in a pool has
  // no balance row for it, and resolving markets from balances alone would drop the row entirely.
  const tokens = [
    ...new Set([...perWallet.flatMap((entry) => entry.tokens), ...tokensFromLiquidityLegs(preloadedLegs?.legs ?? [])]),
  ];
  if (tokens.length === 0) {
    return [];
  }

  const { markets } = await searchAllMarkets({ chainIds: [chainId], tokens, collateralProfile });
  // Expanded once for the whole wallet set: the per-wallet calls below then resolve every parent
  // chain locally instead of each issuing its own ancestor query.
  const pricingPool = await loadMarketsWithAncestors(markets, chainId, collateralProfile);

  // One fetch for the whole wallet set. Running it per wallet re-issued the same pool and event
  // queries with only the owner filter changed, and this is the metered half of the request.
  let lpByWallet: LiquidityBalancesByOwner = new Map();
  try {
    lpByWallet = await getWalletsLiquidityBalances(chainId, wallets, markets, preloadedLegs);
  } catch (e) {
    console.warn("buildCurrentPortfolioPositionsForWallets: liquidity holders", e);
  }

  const positionsPerWallet = await Promise.all(
    perWallet.map(async ({ wallet, tokens: walletTokens, holdings }) => {
      const lpBalances = lpByWallet.get(wallet.toLowerCase()) ?? new Map<string, LpTokenHolding>();
      // Union, not the held tokens alone: an outcome token the wallet only owns through a pool has
      // no balance row, and it is a real row worth real money.
      const rowTokens = [...new Set([...walletTokens, ...(lpBalances.keys() as Iterable<Address>)])];
      if (rowTokens.length === 0) return [];
      const balances = rowTokens.map((token) => holdings.get(token.toLowerCase()) ?? 0n);
      const positions = await buildPortfolioPositionsCore(
        chainId,
        rowTokens,
        balances,
        markets,
        false,
        pricingPool,
        lpBalances,
      );
      return positions.map((position) => ({ ...position, sourceWallet: wallet }));
    }),
  );
  return positionsPerWallet.flat();
}
