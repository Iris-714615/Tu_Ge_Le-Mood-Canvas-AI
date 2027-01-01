import { ArrowRight, Check, LogIn, LogOut, Sparkles, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { productCopy, type ProductLocale } from '../product-locale'

export type AccountUser = { id: string; email: string; displayName: string | null }
type AccountOverview = { snapshot?: { credits: number; status: string; nextAction: string }; entitlement?: { credits: number; planId: string; consumedCredits: number } | null }
type AccountDialogProps = {
  locale: ProductLocale
  open: boolean
  onClose: () => void
  onSignedIn?: (user: AccountUser | null) => void
  onOpenMembership?: () => void
}

const ERROR_KEYS: Record<string, keyof typeof productCopy.zh> = {
  email_invalid: 'emailInvalid',
  password_invalid: 'passwordShort',
  invalid_credentials: 'invalidCredentials',
  email_taken: 'invalidCredentials',
  display_name_required: 'displayNameRequired',
  account_unavailable: 'accountUnavailable',
}

export function AccountButton({ locale, onClick, signedIn, label }: { locale: ProductLocale; onClick: () => void; signedIn?: AccountUser | null; label?: string }) {
  const copy = productCopy[locale]
  const name = signedIn?.displayName?.trim() || ''
  const initials = name ? name.slice(0, 1).toUpperCase() : signedIn ? signedIn.email.slice(0, 1).toUpperCase() : ''
  return (
    <button type="button" className={`account-entry ${signedIn ? 'is-signed-in' : ''}`} onClick={onClick} aria-label={label || (signedIn ? copy.account : copy.signIn)}>
      {signedIn ? <span className="account-avatar" aria-hidden="true">{initials}</span> : <LogIn aria-hidden="true" />}
      <span className="account-entry-copy"><strong>{signedIn ? name || copy.account : copy.signIn}</strong><small>{signedIn ? copy.membership : copy.accountValue}</small></span>
      <ArrowRight aria-hidden="true" className="account-entry-arrow" />
    </button>
  )
}

export function AccountDialog({ locale, open, onClose, onSignedIn, onOpenMembership }: AccountDialogProps) {
  const copy = productCopy[locale]
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [user, setUser] = useState<AccountUser | null>(null)
  const [overview, setOverview] = useState<AccountOverview | null>(null)
  const [localOnly, setLocalOnly] = useState(() => typeof localStorage !== 'undefined' ? localStorage.getItem('tugele-local-only') !== '0' : true)
  const [shareCorrections, setShareCorrections] = useState(() => typeof localStorage !== 'undefined' && localStorage.getItem('tugele-share-corrections') === '1')

  useEffect(() => {
    if (!open) return
    setNotice('')
    fetch('/api/account/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(async value => {
        if (value?.user) {
          setUser(value.user as AccountUser)
          const overviewResponse = await fetch('/api/account/overview', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
          if (overviewResponse?.ok) setOverview(await overviewResponse.json().catch(() => null) as AccountOverview)
        }
      })
      .catch(() => {})
  }, [open])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setBusy(true)
    try {
      const response = await fetch(`/api/account/${mode}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, ...(mode === 'register' ? { displayName } : {}) }),
      })
      const body = await response.json().catch(() => ({})) as { user?: AccountUser; error?: string }
      if (!response.ok || !body.user) {
        setNotice(ERROR_KEYS[body.error || ''] ? copy[ERROR_KEYS[body.error || ''] as keyof typeof copy] : copy.accountUnavailable)
        return
      }
      setUser(body.user)
      const overviewResponse = await fetch('/api/account/overview', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
      if (overviewResponse?.ok) setOverview(await overviewResponse.json().catch(() => null) as AccountOverview)
      setNotice(mode === 'register' ? copy.registerSuccess : copy.loginSuccess)
      onSignedIn?.(body.user)
      window.setTimeout(onClose, 700)
    } catch {
      setNotice(copy.accountUnavailable)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    try {
      await fetch('/api/account/logout', { method: 'POST', credentials: 'same-origin' })
      setUser(null)
      setOverview(null)
      onClose()
      onSignedIn?.(null)
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null
  return (
    <dialog className="account-dialog" open aria-label={copy.account}>
      <div className="account-dialog-card">
        <button type="button" className="dialog-close" onClick={onClose} aria-label={copy.close}><X aria-hidden="true" /></button>
        <div className="account-dialog-brand"><span className="account-dialog-mark"><Sparkles aria-hidden="true" /></span><span>{locale === 'en' ? 'Tu Ge Le' : '涂个乐'}</span></div>
        {user ? (
          <div className="account-panel">
            <div className="account-profile-head"><div className="account-profile-avatar">{(user.displayName || user.email).slice(0, 1).toUpperCase()}</div><div><span className="account-eyebrow">{copy.account}</span><h2>{user.displayName || copy.account}</h2><p>{user.email}</p></div></div>
            <div className="account-value-card"><strong>{copy.accountValue}</strong><span>{locale === 'en' ? 'Your sketchbook can follow you across devices.' : '你的画册、回信和纠正记录可以随你走到下一台设备。'}</span><div><Check aria-hidden="true" />{locale === 'en' ? 'Local-first and private by default' : '默认本机优先，隐私由你决定'}</div></div>
            <details className="account-privacy-controls"><summary>{locale === 'en' ? 'Privacy controls' : '隐私控制'}</summary><label><input type="checkbox" checked={localOnly} onChange={event => { const value = event.target.checked; setLocalOnly(value); localStorage.setItem('tugele-local-only', value ? '1' : '0') }} />{locale === 'en' ? 'Keep drawings on this device by default' : '默认只把画保存在这台设备'}</label><label><input type="checkbox" checked={shareCorrections} onChange={event => { const value = event.target.checked; setShareCorrections(value); localStorage.setItem('tugele-share-corrections', value ? '1' : '0') }} />{locale === 'en' ? 'Allow corrections to improve future replies' : '允许用我的更正改进后续回信'}</label><small>{locale === 'en' ? 'Changing this does not delete local drawings.' : '修改这里不会删除本机画作。'}</small></details>
            {overview && <section className="account-overview-strip" aria-label={locale === 'en' ? 'Account overview' : '账户概览'}><div><small>{locale === 'en' ? 'Credits left' : '剩余积分'}</small><strong>{overview.entitlement?.credits ?? overview.snapshot?.credits ?? 0}</strong></div><div><small>{locale === 'en' ? 'Current state' : '当前状态'}</small><strong>{overview.snapshot?.status === 'paid' ? (locale === 'en' ? 'Member' : '会员') : overview.snapshot?.status === 'trial' ? (locale === 'en' ? 'Trial' : '体验中') : (locale === 'en' ? 'Free' : '免费')}</strong></div><div><small>{locale === 'en' ? 'Next step' : '下一步'}</small><strong>{overview.snapshot?.nextAction === 'draw' ? (locale === 'en' ? 'Draw' : '继续画') : (locale === 'en' ? 'Choose a plan' : '选择方案')}</strong></div></section>}
            <div className="account-panel-actions"><button type="button" className="account-primary" onClick={onOpenMembership}><Sparkles aria-hidden="true" />{copy.membership}<ArrowRight aria-hidden="true" /></button><button type="button" className="account-secondary" onClick={() => void logout()} disabled={busy}><LogOut aria-hidden="true" />{copy.logout}</button></div>
          </div>
        ) : (
          <>
            <div className="account-dialog-heading"><span className="account-eyebrow">{locale === 'en' ? 'Your private sketchbook' : '你的私密画册'}</span><h2>{mode === 'login' ? copy.signIn : copy.signUp}</h2><p>{copy.accountHint}</p></div>
            <div className="account-benefits"><span><Check aria-hidden="true" />{locale === 'en' ? 'Keep every letter' : '保存每一封回信'}</span><span><Check aria-hidden="true" />{locale === 'en' ? 'Continue across devices' : '跨设备继续对话'}</span><span><Check aria-hidden="true" />{locale === 'en' ? 'Unlock membership later' : '以后解锁陪伴方案'}</span></div>
            <form onSubmit={submit}>
              {mode === 'register' && <label>{copy.displayName}<input autoComplete="name" value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder={copy.displayNamePlaceholder} maxLength={80} required /></label>}
              <label>{copy.email}<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder={copy.emailPlaceholder} maxLength={254} required /></label>
              <label>{copy.password}<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder={copy.passwordPlaceholder} minLength={8} maxLength={200} required /></label>
              <button type="submit" className="account-primary" disabled={busy}>{busy ? copy.continue + '…' : mode === 'login' ? copy.signIn : copy.signUp}<ArrowRight aria-hidden="true" /></button>
            </form>
            {notice && <p className="account-notice" role="status">{notice}</p>}
            <button type="button" className="account-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setNotice('') }}>{mode === 'login' ? copy.switchToSignUp : copy.switchToSignIn}</button>
            <p className="account-privacy">{copy.accountPrivacy}</p>
            <button type="button" className="account-guest-link" onClick={onClose}>{copy.anonymous}</button>
          </>
        )}
      </div>
    </dialog>
  )
}

