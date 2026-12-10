// Função de servidor (Vercel): entrar no app com o número de celular e a senha.
// O login do Supabase funciona por e-mail. Aqui o servidor acha o e-mail ligado
// àquele celular e faz o login com a senha que a pessoa digitou.
// O e-mail nunca volta para o celular: a resposta é só "entrou" ou "telefone ou senha incorretos".
import { configured, json, adminClient, cleanPhone, phoneEmail, limiter, signIn } from './_comum.js'

const WRONG = 'Telefone ou senha incorretos.'
const tooMany = limiter(10)

export async function POST(request) {
  if (!configured) return json(503, { error: 'Entrar pelo telefone ainda não foi configurado. Use o e-mail por enquanto.' })
  if (tooMany(request)) return json(429, { error: 'Muitas tentativas. Espere alguns minutos e tente de novo.' })

  let body
  try { body = await request.json() } catch { return json(400, { error: WRONG }) }
  const password = String(body?.password || '')
  const digits = cleanPhone(body?.phone)
  if (!digits || !password || password.length > 200) return json(400, { error: WRONG })

  const admin = adminClient()
  const { data: rows, error } = await admin.from('profiles').select('id').in('phone', [digits, '55' + digits]).limit(2)
  if (error) {
    console.error('entrar: falha ao procurar o celular:', error.code, error.message)
    return json(500, { error: 'Não consegui entrar agora. Tente de novo.' })
  }
  // Mais de um cadastro com esse celular: não dá para saber quem é
  if (rows.length > 1) return json(400, { error: WRONG })

  let email
  if (rows.length === 1) {
    const { data: u, error: uErr } = await admin.auth.admin.getUserById(rows[0].id)
    email = uErr ? null : u?.user?.email
  } else {
    // Conta criada pelo celular, mas o cadastro (nome etc.) ainda não foi preenchido
    email = phoneEmail(digits)
  }
  if (!email) return json(400, { error: WRONG })

  const { tokens, error: sErr } = await signIn(email, password)
  if (!tokens) {
    if (/not confirmed/i.test(sErr || '')) return json(400, { error: 'Confirme seu e-mail antes de entrar.' })
    return json(400, { error: WRONG })
  }
  return json(200, tokens)
}
