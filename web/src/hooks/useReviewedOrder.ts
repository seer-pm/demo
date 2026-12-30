import { useGlobalState } from "@/hooks/useGlobalState";
import { useModal } from "@/hooks/useModal";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";

/**
 * A confirmation dialog over a fixed copy of the order it was opened with, so what the user reads is what they
 * confirm. Changing any of the `inputs`, the account, the chain or the slippage makes it another order: the
 * dialog closes, unless this one is already executing.
 */
export function useReviewedOrder<T>(modalId: string, inputs: (string | number | undefined)[], isExecuting: boolean) {
  const { address, chainId } = useAccount();
  const maxSlippage = useGlobalState((state) => state.maxSlippage);
  const { Modal, openModal, closeModal } = useModal(modalId);
  const [reviewed, setReviewed] = useState<{ order: T; key: string }>();

  const key = JSON.stringify([address, chainId, maxSlippage, ...inputs]);
  const keyRef = useRef(key);
  keyRef.current = key;

  const close = () => {
    closeModal();
    setReviewed(undefined);
  };
  const isOutdated = !!reviewed && reviewed.key !== key && !isExecuting;
  useEffect(() => {
    if (isOutdated) close();
  }, [isOutdated]);

  return {
    Modal,
    order: isOutdated ? undefined : reviewed?.order,
    key,
    /** `quotedKey` is the `key` an order was quoted under; one whose inputs changed in the meantime does not open. */
    open: (order: T, quotedKey = key) => {
      if (quotedKey !== keyRef.current) return;
      setReviewed({ order, key: quotedKey });
      openModal();
    },
    close,
  };
}
