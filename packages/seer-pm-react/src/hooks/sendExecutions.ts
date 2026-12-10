import type { Execution, TxNotifierFn } from "@seer-pm/sdk";
import type { Config } from "@wagmi/core";
import { sendCalls, sendTransaction } from "@wagmi/core";
import type { Hex } from "viem";

/**
 * Sends a list of executions: one `sendCalls` batch when the wallet supports EIP-7702,
 * otherwise sequential transactions with progress toasts. `stepTitles` (one per call) replaces
 * the generic "Sending i/n..." toast of the sequential path.
 */
export async function sendExecutions(
  config: Config,
  calls: Execution[],
  chainId: number,
  supports7702: boolean,
  txNotifier: TxNotifierFn,
  messages: { txSent: string; txSuccess: string; stepTitles?: string[] },
): Promise<Hex> {
  if (calls.length === 0) {
    throw new Error("Nothing to send");
  }

  if (supports7702 && calls.length > 1) {
    const result = await txNotifier(
      () =>
        sendCalls(config, {
          calls,
          chainId,
        }),
      {
        txSent: { title: messages.txSent },
        txSuccess: { title: messages.txSuccess },
      },
    );
    if (!result.status) {
      throw result.error;
    }
    return result.receipt.transactionHash;
  }

  let lastHash: Hex | undefined;
  for (let i = 0; i < calls.length; i++) {
    const isLast = i === calls.length - 1;
    const result = await txNotifier(() => sendTransaction(config, calls[i]), {
      txSent: {
        title:
          calls.length === 1 ? messages.txSent : (messages.stepTitles?.[i] ?? `Sending ${i + 1}/${calls.length}...`),
      },
      txSuccess: {
        title: isLast ? messages.txSuccess : `Transaction ${i + 1}/${calls.length} sent.`,
      },
    });
    if (!result.status) {
      throw result.error;
    }
    lastHash = result.receipt.transactionHash;
  }

  return lastHash as Hex;
}

/**
 * Codes for a request the user declined in the wallet, so nothing was sent: EIP-1193
 * `userRejectedRequest` (4001) and EIP-5792 `atomicReadyWalletRejectedUpgrade` (5750), returned by
 * `wallet_sendCalls` when the user turns down the account upgrade a batch needs.
 */
const USER_REJECTION_CODES = new Set([4001, 5750]);

export function isUserRejection(error: unknown): boolean {
  let current: unknown = error;
  while (current && typeof current === "object") {
    if (USER_REJECTION_CODES.has((current as { code?: unknown }).code as number)) {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
