import { useGlobalState } from "@/hooks/useGlobalState";
import { useModal } from "@/hooks/useModal";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";

/**
 * A confirmation dialog over a fixed copy of the order it was opened with, so what the user reads is what they
 * confirm. Changing any of the `inputs`, the account, the chain or the slippage makes it another order: the
 * dialog closes, unless this one is already executing.
 *
 * Quotes expire in minutes, so `refresh` can return the same order at a newer quote for the dialog to show and
 * submit, undefined to keep the one it has while a quote is on its way, or null when the order can no longer be
 * placed as reviewed, which closes the dialog. Nothing is refreshed while the order executes.
 */
export function useReviewedOrder<T>(
  modalId: string,
  inputs: (string | number | undefined)[],
  isExecuting: boolean,
  refresh?: (order: T) => T | undefined | null,
) {
  const { address, chainId } = useAccount();
  const maxSlippage = useGlobalState((state) => state.maxSlippage);
  const { Modal, openModal, closeModal } = useModal(modalId);
  const [reviewedKey, setReviewedKey] = useState<string>();
  const orderRef = useRef<T>();

  const key = JSON.stringify([address, chainId, maxSlippage, ...inputs]);
  const keyRef = useRef(key);
  keyRef.current = key;

  const close = () => {
    closeModal();
    setReviewedKey(undefined);
  };
  const canChange = reviewedKey !== undefined && !isExecuting;
  const refreshed =
    canChange && reviewedKey === key && orderRef.current !== undefined ? refresh?.(orderRef.current) : undefined;
  if (refreshed) orderRef.current = refreshed;

  const isOutdated = canChange && (reviewedKey !== key || refreshed === null);
  useEffect(() => {
    if (isOutdated) close();
  }, [isOutdated]);

  return {
    Modal,
    order: reviewedKey !== undefined && !isOutdated ? orderRef.current : undefined,
    key,
    /** `quotedKey` is the `key` an order was quoted under; one whose inputs changed in the meantime does not open. */
    open: (order: T, quotedKey = key) => {
      if (quotedKey !== keyRef.current) return;
      orderRef.current = order;
      setReviewedKey(quotedKey);
      openModal();
    },
    close,
  };
}
