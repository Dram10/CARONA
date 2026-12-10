import { useState } from 'react'
import { supabase } from '../supabase.js'
import { onlyDigits, showPhone } from '../lib.js'

// Cadastro (primeiro acesso) e edição do perfil.
export default function Perfil({ me, session, done, toast }) {
  const first = !me
  const [name, setName] = useState(me?.name || '')
  // Quem criou a conta pelo celular já chega com ele preenchido
  const [phone, setPhone] = useState(showPhone(me ? me.phone : session.user.user_metadata?.phone || ''))
  const [bairro, setBairro] = useState(me?.bairro || '')
  const [consent, setConsent] = useState(!first)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [deleting, setDeleting] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const digits = onlyDigits(phone).replace(/^55(?=\d{10,11}$)/, '')
    if (digits.length < 10 || digits.length > 11) return setErr('Informe o celular com DDD, ex.: (11) 98765-4321.')
    setBusy(true)
    setErr('')
    const row = { name: name.trim(), phone: digits, bairro: bairro.trim() || null }
    const { error } = first
      ? await supabase.from('profiles').insert({ id: session.user.id, ...row })
      : await supabase.from('profiles').update(row).eq('id', me.id)
    setBusy(false)
    if (error) {
      if (/duplicate|unique|profiles_phone/i.test(error.message)) return setErr('Este celular já está em outro cadastro. Fale com a coordenação.')
      return setErr(error.message)
    }
    toast(first ? 'Cadastro feito! Bem-vindo.' : 'Perfil atualizado.')
    done()
  }

  async function deleteAccount() {
    setBusy(true)
    const { error } = await supabase.rpc('delete_my_account')
    setBusy(false)
    if (error) return setErr('Não foi possível apagar: ' + error.message)
    await supabase.auth.signOut()
    toast('Sua conta foi apagada.')
  }

  return (
    <main>
      <h1>{first ? 'Seu cadastro' : 'Meu perfil'}</h1>
      <p className="sub">
        {first
          ? 'Só falta isso. Seu celular serve para motoristas e passageiros falarem com você pelo WhatsApp.'
          : session.user.email?.endsWith('.invalid') ? 'Conta criada pelo celular' : session.user.email}
      </p>
      <form onSubmit={submit}>
        <label>Nome<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Celular com DDD (WhatsApp)
          <input required type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 98765-4321" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label>Bairro<input maxLength={80} placeholder="Onde você costuma sair" value={bairro} onChange={(e) => setBairro(e.target.value)} /></label>
        {first && (
          <label className="check">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              Autorizo a ONG Sonhar Acordado a guardar meu nome, celular e bairro para organizar caronas. Meu nome
              aparece para membros aprovados pela coordenação. Celular e bairro só aparecem para a coordenação e para quem
              estiver na mesma carona que eu. Posso apagar tudo quando quiser em "Meu perfil".
            </span>
          </label>
        )}
        {err && <p className="error">{err}</p>}
        <button className="btn wide" disabled={busy}>{busy ? 'Salvando…' : first ? 'Concluir cadastro' : 'Salvar'}</button>
        {!first && <button type="button" className="btn ghost wide" onClick={done}>Voltar</button>}
      </form>
      {!first && (
        <>
          <h2>Apagar minha conta</h2>
          <p className="meta">
            Apaga seu login, seu cadastro, as caronas que você oferece, suas reservas e seus pedidos. Não dá para desfazer.
          </p>
          {deleting ? (
            <div className="cbox">
              <b>Tem certeza? Tudo será apagado.</b>
              <div className="acts">
                <button className="btn" onClick={deleteAccount} disabled={busy}>Sim, apagar tudo</button>
                <button className="btn ghost" onClick={() => setDeleting(false)}>Não</button>
              </div>
            </div>
          ) : (
            <button className="btn ghost" onClick={() => setDeleting(true)}>Apagar minha conta</button>
          )}
        </>
      )}
    </main>
  )
}
