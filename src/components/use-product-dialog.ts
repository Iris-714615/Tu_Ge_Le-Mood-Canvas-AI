import { useLayoutEffect, useRef } from 'react'

export function useProductDialog(open: boolean, fallback: '.account-entry' | '.membership-entry') {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    const opener = document.activeElement
    element.showModal()
    return () => {
      element.close()
      // React can remove the dialog before close() has restored the opener.
      // Never steal focus from a newly opened dialog or another active control.
      queueMicrotask(() => {
        if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return
        const target = opener instanceof HTMLElement && opener !== document.body && opener.isConnected
          ? opener : document.querySelector<HTMLElement>(fallback)
        target?.focus({ preventScroll: true })
      })
    }
  }, [open, fallback])
  return dialog
}
