// Função de servidor (Vercel): entrar no app com o número de celular e a senha.
// O login do Supabase funciona por e-mail. Aqui o servidor acha o e-mail ligado
// àquele celular e faz o login com a senha que a pessoa digitou.
// O e-mail nunca volta para o celular: a resposta é só "entrou" ou "telefone ou senha incorretos".
// Precisa da variável CARONA_SUPABASE_SECRET_KEY na Vercel (chave secreta do projeto CARONA, só no servidor).
// Não usamos SUPABASE_SECRET_KEY porque a integração Supabase da Vercel cria essa variável
// apontando para outro projeto.
import { createClient } from '@supabase/supabase-js'

// Usa o mesmo projeto do app (VITE_...) primeiro, para não misturar projetos diferentes
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
const SECRET_KEY = process.env.CARONA_SUPABASE_SECRET_KEY

const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const WRONG = 'Telefone ou senha incorretos.'
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

// Freio simples contra quem tenta adivinhar senhas: no máximo 10 tentativas
// por endereço de internet a cada 10 minutos (vale para cada servidor da Vercel).
const tries = new Map()
function tooMany(ip) {
  const now = Date.now()
  const list = (tries.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000)
  list.push(now)
  tries.set(ip, list)
  if (tries.size > 5000) tries.clear()
  return list.length > 10
}

export async function POST(request) {
  if (!SUPABASE_URL || !ANON_KEY || !SECRET_KEY) {
    return json(503, { error: 'Entrar pelo telefone ainda não foi configurado. Use o e-mail por enquanto.' })
  }
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip'
  if (tooMany(ip)) return json(429, { error: 'Muitas tentativas. Espere alguns minutos e tente de novo.' })

  let body
  try { body = await request.json() } catch { return json(400, { error: WRONG }) }
  const password = String(body?.password || '')
  // Só números, sem o 55 do Brasil, como o cadastro guarda
  const digits = String(body?.phone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (digits.length < 10 || digits.length > 11 || !password || password.length > 200) return json(400, { error: WRONG })

  const admin = createClient(SUPABASE_URL, SECRET_KEY, noSession)
  const { data: rows, error } = await admin.from('profiles').select('id').in('phone', [digits, '55' + digits]).limit(2)
  if (error) {
    console.error('entrar: falha ao procurar o celular:', error.code, error.message)
    return json(500, { error: 'Não consegui entrar agora. Tente de novo.' })
  }
  // Nenhum ou mais de um cadastro com esse celular: não dá para saber quem é
  if (rows.length !== 1) return json(400, { error: WRONG })

  const { data: u, error: uErr } = await admin.auth.admin.getUserById(rows[0].id)
  const email = u?.user?.email
  if (uErr || !email) return json(400, { error: WRONG })

  const pub = createClient(SUPABASE_URL, ANON_KEY, noSession)
  const { data, error: sErr } = await pub.auth.signInWithPassword({ email, password })
  if (sErr || !data?.session) {
    if (/not confirmed/i.test(sErr?.message || '')) return json(400, { error: 'Confirme seu e-mail antes de entrar.' })
    return json(400, { error: WRONG })
  }
  return json(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token })
}
