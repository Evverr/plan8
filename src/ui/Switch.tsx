/** Shared full-size switch. A parent switch button supplies its own accessible state. */
export function Switch({ on, decorative = false }: { on: boolean; decorative?: boolean }) {
  return <span className={on ? 'menu-switch on' : 'menu-switch'}
    role={decorative ? undefined : 'switch'} aria-checked={decorative ? undefined : on}
    aria-hidden={decorative || undefined}><i /></span>;
}
