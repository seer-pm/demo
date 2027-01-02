import clsx from "clsx";
import React, { type KeyboardEvent, forwardRef, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

export interface ModalProps {
  title: string;
  content: React.ReactNode;
  id: string;
  open: boolean;
  className?: string;
  titleClassName?: string;
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/** Tab goes around inside the dialog. Focus moved elsewhere by a click, such as to the wallet's own dialog, stays. */
function keepTabInside(e: KeyboardEvent<HTMLDialogElement>) {
  // A menu the dialog opens at the end of the page sends its events here too
  if (e.key !== "Tab" || e.defaultPrevented || !e.currentTarget.contains(e.target as Node)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const [first, last] = [items[0], items[items.length - 1]];
  const focused = items.indexOf(document.activeElement as HTMLElement);
  if (e.shiftKey ? focused <= 0 : focused === items.length - 1) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

export const Modal = forwardRef<HTMLDialogElement, ModalProps>(
  ({ title, content, id, open, className, titleClassName }, ref) => {
    const titleId = useId();
    const boxRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!open) return;
      const previous = document.activeElement as HTMLElement | null;
      // A field that focuses itself keeps the focus
      if (!boxRef.current?.contains(previous)) boxRef.current?.focus();
      return () => {
        if (!document.activeElement || document.activeElement === document.body) previous?.focus?.();
      };
    }, [open]);

    if (!open) return null;

    return (
      <>
        {createPortal(
          <dialog
            ref={ref}
            id={id}
            className={clsx("modal", open && "modal-open")}
            aria-labelledby={title ? titleId : undefined}
            onKeyDown={keepTabInside}
            aria-hidden={!open}
            open={open}
            aria-modal={open}
          >
            <div ref={boxRef} tabIndex={-1} className={clsx("modal-box outline-none", className)}>
              {title && (
                <h3
                  id={titleId}
                  className={clsx(titleClassName ?? "text-[24px] font-semibold text-center mb-[32px]")}
                  dangerouslySetInnerHTML={{ __html: title }}
                ></h3>
              )}
              <div>{content}</div>
            </div>
          </dialog>,
          document.body,
        )}
      </>
    );
  },
);
