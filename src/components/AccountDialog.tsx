import { LogIn, LogOut, UserRound, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { productCopy, type ProductLocale } from '../product-locale'

export type AccountUser = { id: string; email: string; displayName: string | null }
type AccountDialogProps = {
  locale: ProductLocale
  open: boolean
  onClose: () => void
  onSignedIn?: (user: AccountUser | null) => void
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
  return (
    <button type="button" className="account-entry" onClick={onClick} aria-label={label || (signedIn ? copy.account : copy.signIn)}>
      {signedIn ? <UserRound aria-hidden="true" /> : <LogIn aria-hidden="true" />}
      <span>{signedIn ? signedIn.displayName || copy.account : copy.signIn}</span>
    </button>
  )
}

export function AccountDialog({ locale, open, onClose, onSignedIn }: AccountDialogProps) {
  const copy = productCopy[locale]
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [user, setUser] = useState<AccountUser | null>(null)

  useEffect(() => {
    if (!open) return
    setNotice('')
    fetch('/api/account/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(value => { if (value?.user) setUser(value.user as AccountUser) })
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
        {user ? (
          <div className="account-panel">
            <div className="account-icon"><UserRound aria-hidden="true" /></div>
            <h2>{user.displayName || copy.account}</h2>
            <p>{user.email}</p>
            <p className="account-value">{copy.accountValue}</p>
            <button type="button" className="account-secondary" onClick={() => void logout()} disabled={busy}><LogOut aria-hidden="true" />{copy.logout}</button>
          </div>
        ) : (
          <>
            <div className="account-icon"><UserRound aria-hidden="true" /></div>
            <h2>{mode === 'login' ? copy.signIn : copy.signUp}</h2>
            <p className="account-hint">{copy.accountHint}</p>
            <form onSubmit={submit}>
              {mode === 'register' && <label>{copy.displayName}<input autoComplete="name" value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder={copy.displayNamePlaceholder} maxLength={80} /></label>}
              <label>{copy.email}<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder={copy.emailPlaceholder} maxLength={254} required /></label>
              <label>{copy.password}<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder={copy.passwordPlaceholder} minLength={8} maxLength={200} required /></label>
              <button type="submit" className="account-primary" disabled={busy}>{busy ? '…' : copy.continue}</button>
            </form>
            {notice && <p className="account-notice" role="status">{notice}</p>}
            <button type="button" className="account-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setNotice('') }}>{mode === 'login' ? copy.switchToSignUp : copy.switchToSignIn}</button>
            <small className="account-privacy">{copy.accountPrivacy}</small>
          </>
        )}
      </div>
    </dialog>
  )
}
