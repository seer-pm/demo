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
 * submit, or undefined to keep the one it has. Nothing is refreshed while the order executes.
 */
export function useReviewedOrder<T>(
  modalId: string,
  inputs: (string | number | undefined)[],
  isExecuting: boolean,
  refresh?: (order: T) => T | undefined,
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
  const isOutdated = reviewedKey !== undefined && reviewedKey !== key && !isExecuting;
  useEffect(() => {
    if (isOutdated) close();
  }, [isOutdated]);

  const isOpen = reviewedKey !== undefined && !isOutdated;
  if (isOpen && !isExecuting && orderRef.current) {
    orderRef.current = refresh?.(orderRef.current) ?? orderRef.current;
  }

  return {
    Modal,
    order: isOpen ? orderRef.current : undefined,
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
