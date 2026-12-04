/**
 * sUSDS / USDS / USDC conversion on Ethereum mainnet through Sky's own contracts.
 *
 * Ethereum has no Spark PSM3. Instead:
 * - sUSDS is the ERC-4626 savings vault itself: `redeem` / `deposit` convert to and from USDS with no pool.
 * - USDS <-> USDC goes through Sky's LitePSM, via the `UsdsPsmWrapper` (`buyGem` pays USDC, `sellGem` takes it).
 *   Both take the USDC amount (6 decimals) and charge `tout` / `tin` (WAD fraction) on the USDS side.
 *
 * Limits: `buyGem` pays from the LitePSM pocket's USDC; `sellGem` pays from the DAI the LitePSM holds pre-minted
 * (USDS is converted from it 1:1). A fee of `HALTED` (max uint256) means that direction is switched off.
 */

import type { Address, PublicClient } from "viem";
import { encodeFunctionData, erc20Abi, maxUint256, parseAbi } from "viem";
import { readContract } from "viem/actions";
import { mainnet } from "viem/chains";
import type { Execution } from "./execution";
import { isTwoStringsEqual } from "./quote-utils";
import type { Token } from "./tokens";

export const SKY_MAINNET_TOKENS = {
  sUSDS: { address: "0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD", chainId: mainnet.id, symbol: "sUSDS", decimals: 18 },
  USDS: { address: "0xdC035D45d973E3EC169d2276DDab16f1e407384F", chainId: mainnet.id, symbol: "USDS", decimals: 18 },
  USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", chainId: mainnet.id, symbol: "USDC", decimals: 6 },
} as const satisfies Record<string, Token>;

export type SkyMainnetSymbol = keyof typeof SKY_MAINNET_TOKENS;

/** Sky `UsdsPsmWrapper` in front of the USDC LitePSM (`0xf6e7…3042`). */
export const USDS_PSM_WRAPPER_ADDRESS: Address = "0xA188EEC8F81263234dA3622A406892F3D630f98c";
/** DAI, which the LitePSM holds pre-minted to pay `sellGem`. */
const DAI_ADDRESS: Address = "0x6B175474E89094C44Da98b954EedeAC495271d0F";

const WAD = 10n ** 18n;
/** USDC has 6 decimals, USDS 18. */
const USDC_TO_WAD = 10n ** 12n;
/** LitePSM fee value that halts a direction. */
export const SKY_PSM_HALTED = maxUint256;

export const SUSDS_VAULT_ABI = parseAbi([
  "function previewRedeem(uint256 shares) view returns (uint256)",
  "function previewDeposit(uint256 assets) view returns (uint256)",
  "function redeem(uint256 shares, address receiver, address owner) returns (uint256)",
  "function deposit(uint256 assets, address receiver) returns (uint256)",
]);

export const USDS_PSM_WRAPPER_ABI = parseAbi([
  "function tin() view returns (uint256)",
  "function tout() view returns (uint256)",
  "function psm() view returns (address)",
  "function sellGem(address usr, uint256 gemAmt) returns (uint256 usdsOutWad)",
  "function buyGem(address usr, uint256 gemAmt) returns (uint256 usdsInWad)",
]);

const LITE_PSM_ABI = parseAbi(["function pocket() view returns (address)"]);

export function getSkyMainnetSymbol(address: Address): SkyMainnetSymbol | undefined {
  return (Object.keys(SKY_MAINNET_TOKENS) as SkyMainnetSymbol[]).find((symbol) =>
    isTwoStringsEqual(SKY_MAINNET_TOKENS[symbol].address, address),
  );
}

export type SkyPsmFees = { tin: bigint; tout: bigint };

/** USDS the wrapper pays for `gemAmt` USDC (`sellGem`). */
export function getUsdsOutForUsdc(gemAmt: bigint, tin: bigint): bigint {
  const usdsOut = gemAmt * USDC_TO_WAD;
  return usdsOut - (usdsOut * tin) / WAD;
}

/** USDS the wrapper takes for `gemAmt` USDC (`buyGem`). */
export function getUsdsInForUsdc(gemAmt: bigint, tout: bigint): bigint {
  const usdsIn = gemAmt * USDC_TO_WAD;
  return usdsIn + (usdsIn * tout) / WAD;
}

/** Most USDC that `usdsAmount` buys (`buyGem`), rounded down so the USDS always covers it. */
export function getUsdcOutForUsds(usdsAmount: bigint, tout: bigint): bigint {
  let gemAmt = (usdsAmount * WAD) / ((WAD + tout) * USDC_TO_WAD);
  // The fee is rounded down on chain, so the division above can only undershoot; step down if it ever overshoots.
  while (gemAmt > 0n && getUsdsInForUsdc(gemAmt, tout) > usdsAmount) {
    gemAmt -= 1n;
  }
  return gemAmt;
}

export type SkyMainnetQuote = {
  assetIn: SkyMainnetSymbol;
  assetOut: SkyMainnetSymbol;
  amountIn: bigint;
  /** What the user receives, in `assetOut` units. */
  amountOut: bigint;
  /** USDC moved through the LitePSM, if the route uses it. */
  usdcAmount?: bigint;
  /** USDS passed between the vault and the LitePSM, if the route uses both. */
  usdsAmount?: bigint;
};

export async function fetchSkyPsmFees(client: PublicClient): Promise<SkyPsmFees> {
  const [tin, tout] = await Promise.all([
    readContract(client, { address: USDS_PSM_WRAPPER_ADDRESS, abi: USDS_PSM_WRAPPER_ABI, functionName: "tin" }),
    readContract(client, { address: USDS_PSM_WRAPPER_ADDRESS, abi: USDS_PSM_WRAPPER_ABI, functionName: "tout" }),
  ]);
  return { tin, tout };
}

/**
 * Quote an exact-in conversion between any two of sUSDS, USDS and USDC.
 * The vault rate only grows, so a quote taken before the transaction is never more than what `redeem` pays.
 */
export async function quoteSkyMainnet(
  client: PublicClient,
  assetIn: Address,
  assetOut: Address,
  amountIn: bigint,
): Promise<SkyMainnetQuote> {
  const inSymbol = getSkyMainnetSymbol(assetIn);
  const outSymbol = getSkyMainnetSymbol(assetOut);
  if (!inSymbol || !outSymbol || inSymbol === outSymbol) {
    throw new Error("Unsupported conversion on Ethereum");
  }
  const base = { assetIn: inSymbol, assetOut: outSymbol, amountIn };
  const vault = SKY_MAINNET_TOKENS.sUSDS.address;
  const previewRedeem = (shares: bigint) =>
    readContract(client, { address: vault, abi: SUSDS_VAULT_ABI, functionName: "previewRedeem", args: [shares] });
  const previewDeposit = (assets: bigint) =>
    readContract(client, { address: vault, abi: SUSDS_VAULT_ABI, functionName: "previewDeposit", args: [assets] });

  if (inSymbol === "sUSDS" && outSymbol === "USDS") {
    return { ...base, amountOut: await previewRedeem(amountIn) };
  }
  if (inSymbol === "USDS" && outSymbol === "sUSDS") {
    return { ...base, amountOut: await previewDeposit(amountIn) };
  }

  const fees = await fetchSkyPsmFees(client);
  if (outSymbol === "USDC" && fees.tout === SKY_PSM_HALTED) {
    throw new Error("Sky's USDC PSM is not paying out USDC right now.");
  }
  if (inSymbol === "USDC" && fees.tin === SKY_PSM_HALTED) {
    throw new Error("Sky's USDC PSM is not taking USDC right now.");
  }

  if (inSymbol === "USDS" && outSymbol === "USDC") {
    const usdcAmount = getUsdcOutForUsds(amountIn, fees.tout);
    return { ...base, amountOut: usdcAmount, usdcAmount };
  }
  if (inSymbol === "USDC" && outSymbol === "USDS") {
    return { ...base, amountOut: getUsdsOutForUsdc(amountIn, fees.tin), usdcAmount: amountIn };
  }
  if (inSymbol === "sUSDS" && outSymbol === "USDC") {
    const usdsFromVault = await previewRedeem(amountIn);
    const usdcAmount = getUsdcOutForUsds(usdsFromVault, fees.tout);
    return { ...base, amountOut: usdcAmount, usdcAmount, usdsAmount: getUsdsInForUsdc(usdcAmount, fees.tout) };
  }
  // USDC -> sUSDS
  const usdsAmount = getUsdsOutForUsdc(amountIn, fees.tin);
  return { ...base, amountOut: await previewDeposit(usdsAmount), usdcAmount: amountIn, usdsAmount };
}

export type SkyMainnetLiquidity = {
  /** USDC the LitePSM can pay out (`buyGem`). */
  usdcOut: bigint;
  /** USDS the LitePSM can pay out (`sellGem`), from its pre-minted DAI. */
  usdsOut: bigint;
};

export async function fetchSkyMainnetLiquidity(client: PublicClient): Promise<SkyMainnetLiquidity> {
  const psm = await readContract(client, {
    address: USDS_PSM_WRAPPER_ADDRESS,
    abi: USDS_PSM_WRAPPER_ABI,
    functionName: "psm",
  });
  const pocket = await readContract(client, { address: psm, abi: LITE_PSM_ABI, functionName: "pocket" });
  const [usdcOut, usdsOut] = await Promise.all([
    readContract(client, {
      address: SKY_MAINNET_TOKENS.USDC.address,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [pocket],
    }),
    readContract(client, { address: DAI_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [psm] }),
  ]);
  return { usdcOut, usdsOut };
}

/** True when the LitePSM cannot pay the USDC or USDS leg of this quote. */
export function exceedsSkyMainnetLiquidity(quote: SkyMainnetQuote, liquidity: SkyMainnetLiquidity): boolean {
  if (quote.usdcAmount === undefined) {
    return false;
  }
  if (quote.assetOut === "USDC") {
    return quote.usdcAmount > liquidity.usdcOut;
  }
  // USDC in: the PSM pays USDS
  return getUsdsOutForUsdc(quote.usdcAmount, 0n) > liquidity.usdsOut;
}

export type SkyMainnetStep = {
  /** ERC20 allowance this call needs, if any. */
  approval?: { token: Address; spender: Address; amount: bigint };
  call: Execution<typeof mainnet.id>;
};

function execution(to: Address, data: `0x${string}`): Execution<typeof mainnet.id> {
  return { to, value: 0n, data, chainId: mainnet.id };
}

/** The calls that carry out `quote` for `account`, in order, each with the allowance it needs. */
export function buildSkyMainnetSteps(quote: SkyMainnetQuote, account: Address): SkyMainnetStep[] {
  const vault = SKY_MAINNET_TOKENS.sUSDS.address;
  const redeem = (shares: bigint) =>
    execution(
      vault,
      encodeFunctionData({ abi: SUSDS_VAULT_ABI, functionName: "redeem", args: [shares, account, account] }),
    );
  const deposit = (assets: bigint): SkyMainnetStep => ({
    approval: { token: SKY_MAINNET_TOKENS.USDS.address, spender: vault, amount: assets },
    call: execution(
      vault,
      encodeFunctionData({ abi: SUSDS_VAULT_ABI, functionName: "deposit", args: [assets, account] }),
    ),
  });
  const buyGem = (usdcAmount: bigint, usdsIn: bigint): SkyMainnetStep => ({
    approval: { token: SKY_MAINNET_TOKENS.USDS.address, spender: USDS_PSM_WRAPPER_ADDRESS, amount: usdsIn },
    call: execution(
      USDS_PSM_WRAPPER_ADDRESS,
      encodeFunctionData({ abi: USDS_PSM_WRAPPER_ABI, functionName: "buyGem", args: [account, usdcAmount] }),
    ),
  });
  const sellGem = (usdcAmount: bigint): SkyMainnetStep => ({
    approval: { token: SKY_MAINNET_TOKENS.USDC.address, spender: USDS_PSM_WRAPPER_ADDRESS, amount: usdcAmount },
    call: execution(
      USDS_PSM_WRAPPER_ADDRESS,
      encodeFunctionData({ abi: USDS_PSM_WRAPPER_ABI, functionName: "sellGem", args: [account, usdcAmount] }),
    ),
  });

  const route = `${quote.assetIn}->${quote.assetOut}`;
  switch (route) {
    case "sUSDS->USDS":
      return [{ call: redeem(quote.amountIn) }];
    case "USDS->sUSDS":
      return [deposit(quote.amountIn)];
    case "USDS->USDC":
      return [buyGem(quote.usdcAmount!, quote.amountIn)];
    case "USDC->USDS":
      return [sellGem(quote.amountIn)];
    case "sUSDS->USDC":
      // The vault pays at least the quoted USDS; any rounding remainder (under 0.000001 USDS) stays with the user.
      return [{ call: redeem(quote.amountIn) }, buyGem(quote.usdcAmount!, quote.usdsAmount!)];
    case "USDC->sUSDS":
      return [sellGem(quote.amountIn), deposit(quote.usdsAmount!)];
    default:
      throw new Error(`Unsupported conversion ${route}`);
  }
}
