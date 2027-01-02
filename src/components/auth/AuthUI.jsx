import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD = 8
const COOLDOWN_SECONDS = 60

const INPUT = 'w-full bg-slate-900 border border-slate-800/80 p-2.5 rounded-xl text-[11px] font-mono focus:border-orange-500 outline-none text-slate-200 placeholder-slate-600 transition-colors'
const PRIMARY = 'w-full bg-orange-500/10 text-orange-400 border border-orange-500/30 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest hover:bg-orange-600 hover:text-white transition-all disabled:opacity-40 disabled:hover:bg-orange-500/10 disabled:hover:text-orange-400'
const LINK = 'text-[9px] text-slate-500 hover:text-orange-400 transition-colors uppercase font-mono tracking-tight disabled:opacity-40 disabled:hover:text-slate-500'

const isNotConfirmed = (e) => e?.code === 'email_not_confirmed' || /not confirmed/i.test(e?.message || '')

function errorText(e) {
  const code = e?.code || ''
  const msg = e?.message || ''
  if (code === 'invalid_credentials' || /invalid login/i.test(msg)) return 'Wrong email or password.'
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || e?.status === 429 || /rate limit|security purposes/i.test(msg))
    return 'Too many attempts. Wait a minute and try again.'
  if (code === 'otp_expired' || /expired|invalid.*(token|otp)|token.*invalid/i.test(msg))
    return 'That code is wrong or has expired. Request a new one.'
  if (code === 'weak_password' || /weak|password should/i.test(msg))
    return `Use at least ${MIN_PASSWORD} characters, mixing letters and numbers.`
  if (code === 'same_password' || /different from the old/i.test(msg)) return 'Choose a password different from your old one.'
  if (/session missing/i.test(msg)) return 'Your reset session expired. Start again.'
  if (/did not approve|cancel/i.test(msg)) return 'Sign-in was cancelled.'
  if (/failed to fetch|network/i.test(msg)) return "Can't reach the server. Check your connection."
  return msg || 'Something went wrong. Try again.'
}

function PasswordField({ value, onChange, show, onToggle, placeholder, autoComplete }) {
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        aria-label={placeholder}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className={`${INPUT} pr-12`}
      />
      <button
        type="button"
        onClick={onToggle}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-slate-500 hover:text-orange-400 font-mono uppercase"
      >
        {show ? 'hide' : 'show'}
      </button>
    </div>
  )
}

const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="14" height="14" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
)

export default function AuthUI({ recovering = false, onRecoveryDone, notify }) {
  const [mode, setMode] = useState(recovering ? 'newpass' : 'signin')
  // modes: signin | signup | verify | forgot | recoverCode | newpass
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [cooldown, setCooldown] = useState(0)

  const cleanEmail = email.trim().toLowerCase()
  const fail = (text) => setMsg({ type: 'error', text })

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  // App tells us when a reset code was accepted
  useEffect(() => {
    if (recovering) {
      setMode('newpass')
      setMsg({ type: 'info', text: 'Code accepted. Choose a new passphrase.' })
    }
  }, [recovering])

  const go = (next, message = null) => {
    setMode(next); setMsg(message)
    setCode(''); setPassword(''); setConfirm(''); setShowPw(false)
  }

  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { await fn() }
    catch (err) { fail(errorText(err)) }
    finally { setBusy(false) }
  }

  const needEmail = () => {
    if (!EMAIL_RE.test(cleanEmail)) { fail('Enter a valid email address.'); return false }
    return true
  }

  // ── Google (extension-safe) ──
  const googleLogin = () => run(async () => {
    const isExtension = typeof chrome !== 'undefined' && chrome.identity
    if (!isExtension) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: window.location.origin }
      })
      if (error) throw error
      return
    }
    const redirectURL = chrome.identity.getRedirectURL()
    const authUrl = `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectURL)}`

    const responseUrl = await new Promise((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, (url) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message))
        if (!url) return reject(new Error('Sign-in was cancelled.'))
        resolve(url)
      })
    })

    const params = new URLSearchParams(new URL(responseUrl).hash.substring(1))
    const access_token = params.get('access_token')
    const refresh_token = params.get('refresh_token')
    if (!access_token || !refresh_token) throw new Error('Google sign-in did not return a session. Try again.')
    const { error } = await supabase.auth.setSession({ access_token, refresh_token })
    if (error) throw error
  })

  // ── Sign in ──
  const signIn = (e) => {
    e.preventDefault()
    if (!needEmail()) return
    if (!password) { fail('Enter your password.'); return }
    run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password })
      if (!error) return   // App sees SIGNED_IN
      if (isNotConfirmed(error)) {
        const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: cleanEmail })
        go('verify', {
          type: 'info',
          text: resendError
            ? 'Your email is not verified yet. Enter the code we emailed earlier.'
            : 'Your email is not verified yet. We sent you a new code.'
        })
        setCooldown(COOLDOWN_SECONDS)
        return
      }
      throw error
    })
  }

  // ── Sign up ──
  const signUp = (e) => {
    e.preventDefault()
    if (!needEmail()) return
    if (password.length < MIN_PASSWORD) { fail(`Use at least ${MIN_PASSWORD} characters.`); return }
    run(async () => {
      const { data, error } = await supabase.auth.signUp({ email: cleanEmail, password })
      if (error) throw error
      if (data.session) return   // email confirmation is off: already signed in
      if (data.user && data.user.identities?.length === 0) {
        fail('This email is already registered. Sign in, or reset your passphrase.')
        return
      }
      go('verify', { type: 'info', text: `We sent a code to ${cleanEmail}.` })
      setCooldown(COOLDOWN_SECONDS)
    })
  }

  const verifySignup = (e) => {
    e.preventDefault()
    if (code.length < 6) { fail('Enter the code from your email.'); return }
    run(async () => {
      const { error } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code, type: 'signup' })
      if (error) throw error   // success → SIGNED_IN → App shows the dashboard
    })
  }

  const resendSignup = () => run(async () => {
    const { error } = await supabase.auth.resend({ type: 'signup', email: cleanEmail })
    if (error) throw error
    setCooldown(COOLDOWN_SECONDS)
    setMsg({ type: 'info', text: 'New code sent.' })
  })

  // ── Forgot password ──
  const sendReset = (e) => {
    e.preventDefault()
    if (!needEmail()) return
    run(async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail)
      if (error) throw error
      go('recoverCode', { type: 'info', text: `If an account exists for ${cleanEmail}, we sent a code.` })
      setCooldown(COOLDOWN_SECONDS)
    })
  }

  const resendReset = () => run(async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail)
    if (error) throw error
    setCooldown(COOLDOWN_SECONDS)
    setMsg({ type: 'info', text: 'New code sent.' })
  })

  const verifyRecovery = (e) => {
    e.preventDefault()
    if (code.length < 6) { fail('Enter the code from your email.'); return }
    run(async () => {
      const { error } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code, type: 'recovery' })
      if (error) throw error
      go('newpass', { type: 'info', text: 'Code accepted. Choose a new passphrase.' })
    })
  }

  const setNewPassword = (e) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) { fail(`Use at least ${MIN_PASSWORD} characters.`); return }
    if (password !== confirm) { fail('The two passphrases do not match.'); return }
    run(async () => {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      notify?.('Passphrase updated ✦')
      onRecoveryDone?.()
    })
  }

  const cancelRecovery = async () => {
    setBusy(true)
    await supabase.auth.signOut()   // also clears the recovery flag in App
    setBusy(false)
    go('signin')
  }

  const codeInput = (
    <input
      inputMode="numeric"
      autoComplete="one-time-code"
      aria-label="Verification code"
      maxLength={10}
      placeholder="123456"
      value={code}
      onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
      className={`${INPUT} text-center text-base tracking-[0.4em]`}
    />
  )

  return (
    <div className="w-full flex flex-col gap-3 px-1">
      {msg && (
        <p role="alert" className={`text-[10px] leading-snug text-left px-1 ${msg.type === 'error' ? 'text-red-400' : 'text-emerald-300'}`}>
          {msg.text}
        </p>
      )}

      {(mode === 'signin' || mode === 'signup') && (
        <>
          <button
            onClick={googleLogin}
            disabled={busy}
            className="flex items-center justify-center gap-3 w-full bg-slate-900 border border-orange-500/30 hover:border-orange-500 text-white py-2.5 rounded-xl transition-all shadow-md text-xs font-bold uppercase tracking-wider disabled:opacity-50"
          >
            <GoogleG />
            <span>{busy ? 'Invoking...' : 'Identify with Google'}</span>
          </button>
          <div className="flex items-center gap-2">
            <div className="h-px flex-1 bg-slate-800/60" />
            <span className="text-[8px] text-slate-600 font-mono tracking-widest">OR</span>
            <div className="h-px flex-1 bg-slate-800/60" />
          </div>
        </>
      )}

      {mode === 'signin' && (
        <>
          <form onSubmit={signIn} noValidate className="flex flex-col gap-2">
            <input type="email" aria-label="Email" autoComplete="email" placeholder="SORCERER EMAIL"
              value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
            <PasswordField value={password} onChange={(e) => setPassword(e.target.value)}
              show={showPw} onToggle={() => setShowPw(v => !v)}
              placeholder="SECRET PASSPHRASE" autoComplete="current-password" />
            <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Processing...' : 'Access Sanctum'}</button>
          </form>
          <div className="flex justify-between">
            <button type="button" className={LINK} onClick={() => go('forgot')}>Forgot passphrase?</button>
            <button type="button" className={LINK} onClick={() => go('signup')}>Register</button>
          </div>
        </>
      )}

      {mode === 'signup' && (
        <>
          <form onSubmit={signUp} noValidate className="flex flex-col gap-2">
            <input type="email" aria-label="Email" autoComplete="email" placeholder="SORCERER EMAIL"
              value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
            <PasswordField value={password} onChange={(e) => setPassword(e.target.value)}
              show={showPw} onToggle={() => setShowPw(v => !v)}
              placeholder={`NEW PASSPHRASE (${MIN_PASSWORD}+ CHARS)`} autoComplete="new-password" />
            <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Processing...' : 'Create Identity'}</button>
          </form>
          <button type="button" className={LINK} onClick={() => go('signin')}>Already registered? Sign in</button>
        </>
      )}

      {mode === 'verify' && (
        <form onSubmit={verifySignup} noValidate className="flex flex-col gap-2">
          <p className="text-[11px] font-bold text-orange-300 tracking-wider text-left">Verify your email</p>
          <p className="text-[10px] text-slate-400 text-left">Enter the code we sent to <b className="text-slate-200">{cleanEmail}</b>.</p>
          {codeInput}
          <button type="submit" disabled={busy || code.length < 6} className={PRIMARY}>{busy ? 'Checking...' : 'Verify'}</button>
          <div className="flex justify-between">
            <button type="button" disabled={busy || cooldown > 0} onClick={resendSignup} className={LINK}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
            <button type="button" className={LINK} onClick={() => go('signup')}>Wrong email?</button>
          </div>
        </form>
      )}

      {mode === 'forgot' && (
        <form onSubmit={sendReset} noValidate className="flex flex-col gap-2">
          <p className="text-[11px] font-bold text-orange-300 tracking-wider text-left">Reset your passphrase</p>
          <p className="text-[10px] text-slate-400 text-left">We will email you a code.</p>
          <input type="email" aria-label="Email" autoComplete="email" placeholder="SORCERER EMAIL"
            value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
          <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Sending...' : 'Send reset code'}</button>
          <button type="button" className={LINK} onClick={() => go('signin')}>Back to sign in</button>
        </form>
      )}

      {mode === 'recoverCode' && (
        <form onSubmit={verifyRecovery} noValidate className="flex flex-col gap-2">
          <p className="text-[11px] font-bold text-orange-300 tracking-wider text-left">Enter your reset code</p>
          {codeInput}
          <button type="submit" disabled={busy || code.length < 6} className={PRIMARY}>{busy ? 'Checking...' : 'Verify code'}</button>
          <div className="flex justify-between">
            <button type="button" disabled={busy || cooldown > 0} onClick={resendReset} className={LINK}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
            <button type="button" className={LINK} onClick={() => go('forgot')}>Wrong email?</button>
          </div>
        </form>
      )}

      {mode === 'newpass' && (
        <form onSubmit={setNewPassword} noValidate className="flex flex-col gap-2">
          <p className="text-[11px] font-bold text-orange-300 tracking-wider text-left">Choose a new passphrase</p>
          <PasswordField value={password} onChange={(e) => setPassword(e.target.value)}
            show={showPw} onToggle={() => setShowPw(v => !v)}
            placeholder={`NEW PASSPHRASE (${MIN_PASSWORD}+ CHARS)`} autoComplete="new-password" />
          <PasswordField value={confirm} onChange={(e) => setConfirm(e.target.value)}
            show={showPw} onToggle={() => setShowPw(v => !v)}
            placeholder="REPEAT PASSPHRASE" autoComplete="new-password" />
          <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Saving...' : 'Set new passphrase'}</button>
          <button type="button" disabled={busy} className={LINK} onClick={cancelRecovery}>Cancel and sign out</button>
        </form>
      )}
    </div>
  )
}