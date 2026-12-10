import { useState } from 'react'
import { supabase } from '../supabase.js'

// Entrar ou criar conta com e-mail ou celular, e senha.
export default function Login({ toast }) {
  const [mode, setMode] = useState('entrar')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    const login = email.trim()
    // Sem @: é um celular. O servidor cuida da conta ligada a ele.
    if (!login.includes('@')) {
      if (!/\d/.test(login)) {
        setBusy(false)
        return setErr('Digite seu e-mail ou seu celular com DDD.')
      }
      const error = await comCelular(mode === 'entrar' ? '/api/entrar' : '/api/cadastrar', login, password)
      setBusy(false)
      if (error) setErr(error)
      return
    }
    const fn = mode === 'entrar' ? supabase.auth.signInWithPassword : supabase.auth.signUp
    const { data, error } = await fn.call(supabase.auth, { email: login, password })
    setBusy(false)
    if (error) return setErr(traduz(error.message))
    if (mode === 'criar' && !data.session) toast('Conta criada! Confira seu e-mail para confirmar e depois entre.')
  }

  return (
    <main>
      <div className="hero">
        <h1>{mode === 'entrar' ? 'Bem-vindo de volta' : 'Criar sua conta'}</h1>
        <p>Caronas entre voluntários e participantes da Sonhar Acordado.</p>
      </div>
      <form onSubmit={submit}>
        <label>E-mail ou celular com DDD
          <input type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required
            placeholder="voce@email.com ou (11) 98765-4321" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode === 'criar' && <p className="meta" style={{ margin: 0 }}>Pode usar só o celular. Se esquecer a senha, peça ajuda à coordenação.</p>}
        <label>Senha
          <input type="password" autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} required minLength={mode === 'criar' ? 8 : 6}
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <p className="error">{err}</p>}
        <button className="btn wide" disabled={busy}>{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
      </form>
      <div className="acts" style={{ marginTop: 14 }}>
        <button className="btn quiet" onClick={() => { setMode(mode === 'entrar' ? 'criar' : 'entrar'); setErr('') }}>
          {mode === 'entrar' ? 'Primeira vez? Criar conta' : 'Já tenho conta'}
        </button>
      </div>
    </main>
  )
}

// Entra ou cria conta pelo celular: o servidor confere celular e senha e devolve a sessão.
async function comCelular(url, phone, password) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password }),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) return out.error || 'Não consegui entrar agora. Tente de novo.'
    const { error } = await supabase.auth.setSession({ access_token: out.access_token, refresh_token: out.refresh_token })
    return error ? 'Não consegui entrar agora. Tente de novo.' : null
  } catch {
    return 'Sem conexão. Confira a internet e tente de novo.'
  }
}

function traduz(m) {
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.'
  if (/already registered/i.test(m)) return 'Este e-mail já tem conta. Use "Já tenho conta".'
  if (/Password should be/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.'
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail antes de entrar.'
  return m
}
