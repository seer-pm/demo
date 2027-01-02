import type { Address, Client } from "viem";
import { sendTransaction, waitForTransactionReceipt } from "viem/actions";
import type { Execution } from "./execution";

/**
 * Sends one step of a sequence and waits for it to succeed. Each step spends what the one before it left in the
 * wallet, so this throws when it reverts or the user cancels it, and the steps after it must not run.
 */
export async function sendAndWait(
  client: Client,
  account: Address,
  call: Execution,
  reportStatus?: (status: "awaiting_wallet" | "confirming") => void,
): Promise<`0x${string}`> {
  reportStatus?.("awaiting_wallet");
  const hash = await sendTransaction(client, { ...call, account, chain: client.chain });
  reportStatus?.("confirming");
  let isCancelled = false;
  const receipt = await waitForTransactionReceipt(client, {
    hash,
    onReplaced: ({ reason }) => {
      isCancelled = reason !== "repriced";
    },
  });
  if (receipt.status === "reverted" || isCancelled) {
    const message = isCancelled ? "Transaction cancelled" : "Transaction reverted";
    throw Object.assign(new Error(message), { shortMessage: message });
  }
  return receipt.transactionHash;
}
