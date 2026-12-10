// Partes usadas por api/entrar.js e api/cadastrar.js (arquivos com _ não viram endereço na Vercel).
// Precisa da variável CARONA_SUPABASE_SECRET_KEY na Vercel (chave secreta do projeto CARONA, só no servidor).
// Não usamos SUPABASE_SECRET_KEY porque a integração Supabase da Vercel cria essa variável
// apontando para outro projeto.
import { createClient } from '@supabase/supabase-js'

// Usa o mesmo projeto do app (VITE_...) primeiro, para não misturar projetos diferentes
export const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
export const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
export const SECRET_KEY = process.env.CARONA_SUPABASE_SECRET_KEY
export const configured = Boolean(SUPABASE_URL && ANON_KEY && SECRET_KEY)

export const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
export const adminClient = () => createClient(SUPABASE_URL, SECRET_KEY, noSession)
export const publicClient = () => createClient(SUPABASE_URL, ANON_KEY, noSession)

// Quem cria a conta só com o celular ganha um e-mail interno, que nunca recebe mensagens.
// O login do Supabase precisa de um e-mail; a pessoa nunca vê esse endereço.
export const PHONE_EMAIL_DOMAIN = 'celular.sonharacordado.invalid'
export const phoneEmail = (digits) => `${digits}@${PHONE_EMAIL_DOMAIN}`

// Só números, sem o 55 do Brasil, como o cadastro guarda. Devolve '' se não for um celular válido.
export function cleanPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  return d.length >= 10 && d.length <= 11 ? d : ''
}

// Freio simples contra abuso: no máximo `max` tentativas por endereço de internet
// a cada 10 minutos (vale para cada servidor da Vercel).
export function limiter(max) {
  const tries = new Map()
  return (request) => {
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip'
    const now = Date.now()
    const list = (tries.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000)
    list.push(now)
    tries.set(ip, list)
    if (tries.size > 5000) tries.clear()
    return list.length > max
  }
}

// Faz o login com e-mail e senha e devolve só os dois tokens da sessão.
export async function signIn(email, password) {
  const { data, error } = await publicClient().auth.signInWithPassword({ email, password })
  if (error || !data?.session) return { error: error?.message || 'sem sessão' }
  return { tokens: { access_token: data.session.access_token, refresh_token: data.session.refresh_token } }
}
