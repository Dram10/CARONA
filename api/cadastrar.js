// Função de servidor (Vercel): criar conta só com o celular e uma senha, sem e-mail.
// A conta ganha um e-mail interno (que nunca recebe mensagens) e já entra no app.
// Como no cadastro por e-mail, a pessoa só vê caronas depois que a coordenação aprovar.
import { configured, json, adminClient, cleanPhone, phoneEmail, limiter, signIn } from './_comum.js'

const tooMany = limiter(5)
const TAKEN = 'Este celular já tem conta. Toque em "Já tenho conta" para entrar.'

export async function POST(request) {
  if (!configured) return json(503, { error: 'Criar conta pelo celular ainda não foi configurado. Use o e-mail por enquanto.' })
  if (tooMany(request)) return json(429, { error: 'Muitas tentativas. Espere alguns minutos e tente de novo.' })

  let body
  try { body = await request.json() } catch { return json(400, { error: 'Dados inválidos.' }) }
  const password = String(body?.password || '')
  const digits = cleanPhone(body?.phone)
  if (!digits) return json(400, { error: 'Digite o celular com DDD, ex.: (11) 98765-4321.' })
  if (password.length < 8 || password.length > 72) return json(400, { error: 'A senha precisa ter pelo menos 8 caracteres.' })

  const admin = adminClient()
  const { data: rows, error } = await admin.from('profiles').select('id').in('phone', [digits, '55' + digits]).limit(1)
  if (error) {
    console.error('cadastrar: falha ao procurar o celular:', error.code, error.message)
    return json(500, { error: 'Não consegui criar a conta agora. Tente de novo.' })
  }
  if (rows.length) return json(400, { error: TAKEN })

  const email = phoneEmail(digits)
  const { error: cErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // o e-mail é interno: não há o que confirmar
    user_metadata: { phone: digits },
  })
  if (cErr) {
    if (/already|registered|exists/i.test(cErr.message)) return json(400, { error: TAKEN })
    if (/password/i.test(cErr.message)) return json(400, { error: 'Essa senha não foi aceita. Use pelo menos 8 caracteres, misturando letras e números.' })
    console.error('cadastrar: falha ao criar a conta:', cErr.status, cErr.message)
    return json(500, { error: 'Não consegui criar a conta agora. Tente de novo.' })
  }

  const { tokens } = await signIn(email, password)
  if (!tokens) return json(500, { error: 'A conta foi criada, mas não consegui entrar. Toque em "Já tenho conta".' })
  return json(200, tokens)
}
