import { ArrowRight, Check, LogIn, LogOut, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useProductDialog } from './use-product-dialog'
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
      <span className="account-entry-avatar" aria-hidden="true">{signedIn ? initials : <LogIn />}</span>
      <span className="account-entry-copy"><small>{signedIn ? (locale === 'en' ? 'Your sketchbook' : '你的画册') : (locale === 'en' ? 'Private sketchbook' : '私密画册')}</small><strong>{signedIn ? name || copy.account : copy.signIn}</strong></span>
      <span className="account-entry-status">{signedIn ? (locale === 'en' ? 'Open' : '打开') : (locale === 'en' ? 'Save' : '保存')}</span>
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
  const dialog = useProductDialog(open, '.account-entry')
  const revision = useRef(0)
  const [user, setUser] = useState<AccountUser | null>(null)
  const [overview, setOverview] = useState<AccountOverview | null>(null)

  useEffect(() => {
    const current = ++revision.current
    if (!open) {
      setMode('login')
      setEmail('')
      setPassword('')
      setDisplayName('')
      setUser(null)
      setOverview(null)
      return
    }
    setNotice('')
    fetch('/api/account/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(async value => {
        if (current !== revision.current || !value?.user) return
        setUser(value.user as AccountUser)
        const response = await fetch('/api/account/overview', { credentials: 'same-origin', cache: 'no-store' })
        const data = response.ok ? await response.json() : null
        if (current === revision.current) setOverview(data)
      })
      .catch(() => {})
    return () => { revision.current++ }
  }, [open])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    ++revision.current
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
      setPassword('')
      setUser(body.user)
      onSignedIn?.(body.user)
      onClose()
    } catch {
      setNotice(copy.accountUnavailable)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    try {
      const response = await fetch('/api/account/logout', { method: 'POST', credentials: 'same-origin' })
      if (!response.ok || (await response.json()).signedIn !== false) throw new Error('logout_unconfirmed')
      setUser(null)
      setOverview(null)
      onClose()
      setEmail('')
      setDisplayName('')
      onSignedIn?.(null)
    } catch {
      setNotice(locale === 'en' ? 'Sign out could not be confirmed. Please try again.' : '暂时无法确认已退出，请重试。')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null
  return (
    <dialog className="account-dialog" ref={dialog} onCancel={event => { event.preventDefault(); if (!busy) onClose() }} aria-label={copy.account}>
      <div className="account-dialog-card">
        <button type="button" className="dialog-close" disabled={busy} onClick={onClose} aria-label={copy.close}><X aria-hidden="true" /></button>
        <div className="account-dialog-brand"><span className="account-dialog-mark"><Sparkles aria-hidden="true" /></span><span>{locale === 'en' ? 'Tu Ge Le' : '涂个乐'}</span></div>
        {user ? (
          <div className="account-panel">
            {notice && <p className="account-notice" role="alert">{notice}</p>}
            <div className="account-profile-head"><div className="account-profile-avatar">{(user.displayName || user.email).slice(0, 1).toUpperCase()}</div><div><span className="account-eyebrow">{locale === 'en' ? 'Signed in' : '已登录'}</span><h2>{user.displayName || copy.account}</h2><p>{user.email}</p></div><span className="account-profile-status">{locale === 'en' ? 'Active' : '正常'}</span></div>
            <div className="account-value-card"><span className="account-card-label">{locale === 'en' ? 'Your creative continuity' : '你的创作连续性'}</span><strong>{copy.accountValue}</strong><span>{locale === 'en' ? 'Your sketchbook can follow you across devices.' : '你的画册、回信和纠正记录可以随你走到下一台设备。'}</span><div><Check aria-hidden="true" />{locale === 'en' ? 'Local-first and private by default' : '默认本机优先，隐私由你决定'}</div></div>
            <details className="account-privacy-controls">
              <summary>{locale === 'en' ? 'Where your drawings are saved' : '画作保存在哪里'}</summary>
              <small>{locale === 'en' ? 'Drawings stay in this browser until you choose to save them to your account. Signing out keeps local copies, including drawings restored from your account. On a shared device, remove local copies from the sketchbook when you finish.' : '画作默认保存在这个浏览器里。只有你确认后，才会存入账户。退出登录后，本机仍会保留画作，包括从账户找回的画。使用共享设备时，请在画册中清理本机副本。'}</small>
            </details>
            {overview && <section className="account-overview-strip" aria-label={locale === 'en' ? 'Account overview' : '账户概览'}><div><small>{locale === 'en' ? 'Credits left' : '剩余积分'}</small><strong>{overview.entitlement?.credits ?? overview.snapshot?.credits ?? 0}</strong></div><div><small>{locale === 'en' ? 'Current state' : '当前状态'}</small><strong>{overview.snapshot?.status === 'paid' ? (locale === 'en' ? 'Member' : '会员') : overview.snapshot?.status === 'trial' ? (locale === 'en' ? 'Trial' : '体验中') : (locale === 'en' ? 'Free' : '免费')}</strong></div><div><small>{locale === 'en' ? 'Next step' : '下一步'}</small><strong>{overview.snapshot?.nextAction === 'draw' ? (locale === 'en' ? 'Draw' : '继续画') : (locale === 'en' ? 'Choose a plan' : '选择方案')}</strong></div></section>}
            <div className="account-panel-actions"><button type="button" className="account-primary" onClick={onOpenMembership}><Sparkles aria-hidden="true" />{copy.membership}<ArrowRight aria-hidden="true" /></button><button type="button" className="account-secondary" onClick={() => void logout()} disabled={busy}><LogOut aria-hidden="true" />{copy.logout}</button></div>
          </div>
        ) : (
          <div className="account-auth-layout">
              <aside className="account-auth-rail"><span className="account-rail-kicker">{locale === 'en' ? 'A place to return to' : '给自己留一处可回来的地方'}</span><h2>{locale === 'en' ? 'Keep your drawings and letters together.' : '留住今天的画和回信'}</h2><p>{locale === 'en' ? 'Once you confirm, your saved sketchbook can travel with you to another device.' : '确认保存到账户后，换台设备也能翻到当时的回信。'}</p><div className="account-rail-list"><span><Check aria-hidden="true" />{locale === 'en' ? 'Your words stay connected' : '你的原话始终连在一起'}</span><span><Check aria-hidden="true" />{locale === 'en' ? 'Privacy choices stay yours' : '隐私选择始终由你决定'}</span><span><Check aria-hidden="true" />{locale === 'en' ? 'Membership is optional' : '会员始终是可选项'}</span></div></aside>
              <section className="account-auth-form"><div className="account-dialog-heading"><span className="account-eyebrow">{locale === 'en' ? 'Your private sketchbook' : '你的私密画册'}</span><h2>{mode === 'login' ? copy.signIn : copy.signUp}</h2><p>{copy.accountHint}</p></div>
            <form onSubmit={submit}>
              {mode === 'register' && <label>{copy.displayName}<input autoComplete="name" value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder={copy.displayNamePlaceholder} maxLength={80} required /></label>}
              <label>{copy.email}<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder={copy.emailPlaceholder} maxLength={254} required /></label>
              <label>{copy.password}<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder={copy.passwordPlaceholder} minLength={8} maxLength={200} required /></label>
              <button type="submit" className="account-primary" disabled={busy}>{busy ? copy.continue + '…' : mode === 'login' ? copy.signIn : copy.signUp}<ArrowRight aria-hidden="true" /></button>
            </form>
            {notice && <p className="account-notice" role="status">{notice}</p>}
            <button type="button" className="account-link" disabled={busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setNotice('') }}>{mode === 'login' ? copy.switchToSignUp : copy.switchToSignIn}</button>
            <p className="account-privacy">{copy.accountPrivacy}</p>
            <button type="button" className="account-guest-link" disabled={busy} onClick={onClose}>{copy.anonymous}</button></section></div>
        )}
      </div>
    </dialog>
  )
}

