import { type Address, formatUnits, parseUnits } from "viem";

import { base, optimism } from "@/lib/chains";
import { SupportedChain } from "@seer-pm/sdk";
import { getPublicClientByChainId } from "./config";

/**
 * Spark's PSM3 on Base. sUSDS is worth the same on Optimism, but Spark drained its PSM3 there on 2026-11-23 and
 * stopped looking after that chain's rate feed, so both chains are priced from Base.
 */
const BASE_PSM3: Address = "0x1601843c5E9bC251A3272907010AFa41Fa18347E";
const SUSDS_CHAINS: SupportedChain[] = [optimism.id, base.id];

const abi = [
  {
    inputs: [],
    name: "susds",
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [],
    name: "usds",
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      { name: "assetIn", type: "address" },
      { name: "assetOut", type: "address" },
      { name: "amountIn", type: "uint256" },
    ],
    name: "previewSwapExactIn",
    outputs: [{ name: "amountOut", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
] as const;

export async function fetchSUSDSPriceFromContract(chainId: SupportedChain) {
  try {
    if (!SUSDS_CHAINS.includes(chainId)) {
      return 0;
    }

    const psm = BASE_PSM3;
    const client = getPublicClientByChainId(base.id);

    const [susds, usds] = await Promise.all([
      client.readContract({
        address: psm,
        abi,
        functionName: "susds",
      }),
      client.readContract({
        address: psm,
        abi,
        functionName: "usds",
      }),
    ]);

    const amountOut = await client.readContract({
      address: psm,
      abi,
      functionName: "previewSwapExactIn",
      args: [
        susds,
        usds,
        parseUnits("1", 18), // 1 sUSDS
      ],
    });

    return Number(formatUnits(amountOut, 18));
    // biome-ignore lint/suspicious/noExplicitAny:
  } catch (e: any) {
    console.log("get susds price from contract failed", e.message);
    return 0;
  }
}
