import { useRef, type RefObject } from "react";

/**
 * For a dialog with no Radix trigger: gives the keyboard back to what opened it, or to the menu
 * button when the opener is gone, such as a menu item. Call `rememberOpener` in `onOpenAutoFocus`
 * and pass `onCloseAutoFocus` to the content.
 */
export function useReturnFocus(menuButtonRef?: RefObject<HTMLElement | null>) {
  const openerRef = useRef<Element | null>(null);
  const rememberOpener = () => {
    openerRef.current = document.activeElement;
  };
  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    const opener = openerRef.current;
    const target = opener?.isConnected ? opener : menuButtonRef?.current;
    if (target instanceof HTMLElement) target.focus();
  };
  return { rememberOpener, onCloseAutoFocus };
}
