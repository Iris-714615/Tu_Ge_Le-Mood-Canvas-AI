export type InteractionCheck = { key: string; pass: boolean; detail: string }

export function checkInteractionContract(input: { hasMainCta: boolean; ctaHasLabel: boolean; dialogsHaveClose: boolean; focusReturn: boolean; keyboardCanvas: boolean; reducedMotionHonored: boolean }): InteractionCheck[] {
  return [
    { key: 'main_cta', pass: input.hasMainCta, detail: 'first use has a single next action' },
    { key: 'cta_label', pass: input.ctaHasLabel, detail: 'primary actions are readable in both locales' },
    { key: 'dialog_close', pass: input.dialogsHaveClose, detail: 'dialogs can be closed without guessing' },
    { key: 'focus_return', pass: input.focusReturn, detail: 'focus returns to the trigger after a dialog closes' },
    { key: 'keyboard_canvas', pass: input.keyboardCanvas, detail: 'drawing can be navigated with keyboard affordances' },
    { key: 'reduced_motion', pass: input.reducedMotionHonored, detail: 'reduced motion preference is respected' },
  ]
}

export function interactionReady(checks: InteractionCheck[]) {
  return checks.every(check => check.pass)
}
