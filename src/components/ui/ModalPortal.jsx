import { useEffect } from 'react';
import { createPortal } from 'react-dom';

let activeModalLocks = 0;
let savedOverflow = '';

/**
 * Portals modals/drawers directly into document.body (escaping ancestor transforms/filters)
 * and safely reference-counts body scroll locking across mount/unmount.
 */
export default function ModalPortal({ children, lockScroll = true }) {
  useEffect(() => {
    if (!lockScroll || typeof document === 'undefined') return undefined;
    if (activeModalLocks === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeModalLocks += 1;
    return () => {
      activeModalLocks = Math.max(0, activeModalLocks - 1);
      if (activeModalLocks === 0) {
        document.body.style.overflow = savedOverflow;
      }
    };
  }, [lockScroll]);

  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
