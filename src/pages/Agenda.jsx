import React, { useEffect, useMemo, useState } from 'react'
import Nav from '../components/Nav'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { gerarImagemAgenda, gerarImagemVisita, nomeArquivoAgenda, tituloData } from '../lib/agendaImagem'
import logo from '../assets/logo.png'

// ── Helpers ───────────────────────────────────────────────────────────────────
const HORARIOS = Array.from({ length: 48 }, (_, i) =>
  `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

function isoHoje(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function somarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

const VAZIO = {
  cliente: '', horario: '08:00', local_saida: 'cliente', tecnicos: [],
  responsavel: '', trabalho: '', material_separado: false,
  levar_apr: false, levar_nf: false, integracao: false, obs: '',
}

// ── Estilos base ──────────────────────────────────────────────────────────────
const inputSt = {
  width: '100%', padding: '8px 10px', fontSize: 13, border: '1px solid var(--border-2)',
  borderRadius: 'var(--radius)', background: '#fff', color: 'var(--text)', fontFamily: 'inherit',
}
const labelSt = { display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-2)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '.05em' }
const btnSt = (variant = 'secondary') => ({
  padding: '8px 14px', fontSize: 13, fontWeight: 500, borderRadius: 'var(--radius)', cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
  ...(variant === 'primary' && { background: 'var(--gv-black)', color: '#fff', border: '1px solid var(--gv-black)' }),
  ...(variant === 'yellow' && { background: 'var(--gv-yellow)', color: 'var(--gv-black)', border: '1px solid var(--gv-yellow)' }),
  ...(variant === 'secondary' && { background: '#fff', color: 'var(--text)', border: '1px solid var(--border-2)' }),
  ...(variant === 'danger' && { background: '#fff', color: 'var(--red)', border: '1px solid var(--red-bg)' }),
})

function Toggle({ value, onChange, opcoes }) {
  return (
    <div style={{ display: 'inline-flex', border: '1px solid var(--border-2)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
      {opcoes.map(([v, label]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)} style={{
          padding: '7px 16px', fontSize: 13, border: 'none', cursor: 'pointer',
          background: value === v ? 'var(--gv-black)' : '#fff',
          color: value === v ? '#fff' : 'var(--text-2)', fontWeight: value === v ? 600 : 400,
        }}>{label}</button>
      ))}
    </div>
  )
}

function Modal({ titulo, onVoltar, children, largura = 560 }) {
  // Não fecha ao clicar fora — só pelo "Voltar" ou pelos botões
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 200, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '40px 16px' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius-lg)', width: '100%', maxWidth: largura, padding: '20px 22px', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <button onClick={onVoltar} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--text-2)', padding: 0, lineHeight: 1 }} aria-label="Voltar">‹</button>
          <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>{titulo}</h2>
        </div>
        {children}
      </div>
    </div>
  )
}

// ── Formulário da visita ──────────────────────────────────────────────────────
function FormVisita({ inicial, tecnicos, clientes, onCancelar, onSalvar }) {
  const [f, setF] = useState(inicial)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const set = (k, v) => { setF(prev => ({ ...prev, [k]: v })); setErro('') }

  // Técnicos ativos + os que já estão na visita (mesmo se desativados depois)
  const nomesTec = useMemo(() => {
    const ativos = tecnicos.filter(t => t.ativo).map(t => t.nome)
    return [...new Set([...ativos, ...f.tecnicos])]
  }, [tecnicos, f.tecnicos])

  function toggleTec(nome) {
    set('tecnicos', f.tecnicos.includes(nome) ? f.tecnicos.filter(n => n !== nome) : [...f.tecnicos, nome])
  }

  async function salvar() {
    if (!f.cliente.trim()) return setErro('Informe o cliente.')
    if (f.tecnicos.length === 0) return setErro('Escolha pelo menos um técnico.')
    if (!f.trabalho.trim()) return setErro('Descreva o trabalho a ser realizado.')
    setSalvando(true)
    const ok = await onSalvar(f)
    if (!ok) setSalvando(false)
  }

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 12, marginBottom: 14 }}>
        <div>
          <label style={labelSt}>Cliente</label>
          <input list="agenda-clientes" value={f.cliente} onChange={e => set('cliente', e.target.value)} placeholder="Comece a digitar…" style={inputSt} />
          <datalist id="agenda-clientes">
            {clientes.map(c => <option key={c.id} value={c.nome} />)}
          </datalist>
        </div>
        <div>
          <label style={labelSt}>Horário</label>
          <select value={f.horario} onChange={e => set('horario', e.target.value)} style={inputSt}>
            {HORARIOS.map(h => <option key={h} value={h}>{h}</option>)}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelSt}>Saída</label>
        <Toggle value={f.local_saida} onChange={v => set('local_saida', v)} opcoes={[['cliente', 'Direto no cliente'], ['gvk', 'Da GVK']]} />
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelSt}>Técnicos</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {nomesTec.map(nome => {
            const on = f.tecnicos.includes(nome)
            return (
              <button key={nome} type="button" onClick={() => toggleTec(nome)} style={{
                padding: '6px 12px', fontSize: 13, borderRadius: 20, cursor: 'pointer',
                border: `1px solid ${on ? 'var(--gv-yellow)' : 'var(--border-2)'}`,
                background: on ? 'var(--gv-yellow-lt)' : '#fff',
                color: on ? 'var(--gv-black)' : 'var(--text-2)', fontWeight: on ? 600 : 400,
              }}>{on ? '✓ ' : ''}{nome}</button>
            )
          })}
          {nomesTec.length === 0 && <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Nenhum técnico cadastrado. Use o botão "Técnicos" na agenda.</span>}
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelSt}>Responsável no cliente</label>
        <input value={f.responsavel} onChange={e => set('responsavel', e.target.value)} placeholder="Julio Cesar" style={inputSt} />
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelSt}>Trabalho a ser realizado</label>
        <textarea value={f.trabalho} onChange={e => set('trabalho', e.target.value)} rows={3} placeholder="Manutenção em compressor CSD125 série 1028" style={{ ...inputSt, resize: 'vertical' }} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginBottom: 14 }}>
        <div>
          <label style={labelSt}>Material separado?</label>
          <Toggle value={f.material_separado} onChange={v => set('material_separado', v)} opcoes={[[true, 'Sim'], [false, 'Não']]} />
        </div>
        <div>
          <label style={labelSt}>Integração?</label>
          <Toggle value={f.integracao} onChange={v => set('integracao', v)} opcoes={[[true, 'Sim'], [false, 'Não']]} />
        </div>
        <div>
          <label style={labelSt}>Levar junto</label>
          <div style={{ display: 'flex', gap: 14, paddingTop: 7 }}>
            <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={f.levar_apr} onChange={e => set('levar_apr', e.target.checked)} /> APR
            </label>
            <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={f.levar_nf} onChange={e => set('levar_nf', e.target.checked)} /> NF
            </label>
          </div>
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <label style={labelSt}>Observações</label>
        <textarea value={f.obs} onChange={e => set('obs', e.target.value)} rows={2} style={{ ...inputSt, resize: 'vertical' }} />
      </div>

      {erro && <p style={{ fontSize: 12, color: 'var(--red)', marginBottom: 12 }}>{erro}</p>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button onClick={onCancelar} style={btnSt('secondary')}>Cancelar</button>
        <button onClick={salvar} disabled={salvando} style={{ ...btnSt('primary'), opacity: salvando ? .6 : 1 }}>{salvando ? 'Salvando…' : 'Salvar visita'}</button>
      </div>
    </>
  )
}

// ── Cadastro de técnicos ──────────────────────────────────────────────────────
function GerenciarTecnicos({ tecnicos, onVoltar, onMudou }) {
  const [novo, setNovo] = useState('')
  const [erro, setErro] = useState('')

  async function adicionar() {
    const nome = novo.trim()
    if (!nome) return setErro('Digite o nome do técnico.')
    if (tecnicos.some(t => t.nome.toLowerCase() === nome.toLowerCase())) return setErro('Esse técnico já está cadastrado.')
    const { error } = await supabase.from('agenda_tecnicos').insert({ nome })
    if (error) return setErro('Não foi possível salvar: ' + error.message)
    setNovo(''); setErro(''); onMudou()
  }

  async function alternar(t) {
    if (t.ativo && !window.confirm(`Desativar ${t.nome}? Ele deixa de aparecer na hora de montar a agenda (as visitas antigas continuam iguais).`)) return
    await supabase.from('agenda_tecnicos').update({ ativo: !t.ativo }).eq('id', t.id)
    onMudou()
  }

  return (
    <Modal titulo="Técnicos" onVoltar={onVoltar} largura={440}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
        <input value={novo} onChange={e => { setNovo(e.target.value); setErro('') }} onKeyDown={e => e.key === 'Enter' && adicionar()} placeholder="Nome do técnico" style={inputSt} />
        <button onClick={adicionar} style={btnSt('primary')}>Adicionar</button>
      </div>
      {erro && <p style={{ fontSize: 12, color: 'var(--red)', marginBottom: 6 }}>{erro}</p>}
      <div style={{ marginTop: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
        {tecnicos.map((t, i) => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px', borderTop: i ? '1px solid var(--border)' : 'none' }}>
            <span style={{ fontSize: 13, color: t.ativo ? 'var(--text)' : 'var(--text-3)', textDecoration: t.ativo ? 'none' : 'line-through' }}>{t.nome}</span>
            <button onClick={() => alternar(t)} style={{ ...btnSt('secondary'), padding: '4px 10px', fontSize: 12 }}>{t.ativo ? 'Desativar' : 'Reativar'}</button>
          </div>
        ))}
        {tecnicos.length === 0 && <p style={{ padding: 14, fontSize: 12, color: 'var(--text-3)' }}>Nenhum técnico ainda.</p>}
      </div>
    </Modal>
  )
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function Agenda() {
  const { user } = useAuth()
  const [data, setData] = useState(isoHoje(1))
  const [visitas, setVisitas] = useState([])
  const [tecnicos, setTecnicos] = useState([])
  const [clientes, setClientes] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [form, setForm] = useState(null)          // { id?, ...campos }
  const [verTecnicos, setVerTecnicos] = useState(false)
  const [preview, setPreview] = useState(null)    // { url, blob }
  const [erro, setErro] = useState('')

  async function carregarCadastros() {
    const [t, c] = await Promise.all([
      supabase.from('agenda_tecnicos').select('*').order('nome'),
      supabase.from('agenda_clientes').select('*').order('nome'),
    ])
    setTecnicos(t.data || [])
    setClientes(c.data || [])
  }

  async function carregarVisitas() {
    setCarregando(true)
    const { data: rows, error } = await supabase.from('agenda_visitas').select('*')
      .eq('data', data).order('horario').order('created_at')
    if (error) setErro('Erro ao carregar a agenda: ' + error.message)
    setVisitas(rows || [])
    setCarregando(false)
  }

  useEffect(() => { carregarCadastros() }, [])
  useEffect(() => { carregarVisitas() }, [data])

  // Prévia da imagem sempre atualizada
  useEffect(() => {
    let url = null
    let cancelado = false
    if (visitas.length === 0) { setPreview(null); return }
    gerarImagemAgenda(data, visitas, logo).then(blob => {
      if (cancelado || !blob) return
      url = URL.createObjectURL(blob)
      setPreview({ url, blob })
    })
    return () => { cancelado = true; if (url) URL.revokeObjectURL(url) }
  }, [visitas, data])

  async function salvarVisita(f) {
    setErro('')
    // Usa a grafia já cadastrada do cliente (ignora maiúsc./minúsc.) ou cadastra o novo
    const digitado = f.cliente.trim().replace(/\s+/g, ' ')
    const existente = clientes.find(c => c.nome.toLowerCase() === digitado.toLowerCase())
    const cliente = existente ? existente.nome : digitado
    if (!existente) {
      await supabase.from('agenda_clientes').upsert({ nome: cliente }, { onConflict: 'nome', ignoreDuplicates: true })
    }

    const registro = {
      data, cliente,
      horario: f.horario, local_saida: f.local_saida, tecnicos: f.tecnicos,
      responsavel: f.responsavel.trim() || null, trabalho: f.trabalho.trim(),
      material_separado: f.material_separado, levar_apr: f.levar_apr, levar_nf: f.levar_nf,
      integracao: f.integracao, obs: f.obs.trim() || null,
      updated_at: new Date().toISOString(),
    }
    const { error } = f.id
      ? await supabase.from('agenda_visitas').update(registro).eq('id', f.id)
      : await supabase.from('agenda_visitas').insert({ ...registro, created_by: user?.id })
    if (error) { setErro('Não foi possível salvar: ' + error.message); setForm(null); return false }

    setForm(null)
    carregarCadastros()
    carregarVisitas()
    return true
  }

  async function excluir(v) {
    if (!window.confirm(`Excluir a visita de ${v.cliente} (${v.horario})?`)) return
    const { error } = await supabase.from('agenda_visitas').delete().eq('id', v.id)
    if (error) return setErro('Não foi possível excluir: ' + error.message)
    carregarVisitas()
  }

  function baixarBlob(blob, nome) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nome
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function compartilharBlob(blob, nome) {
    const file = new File([blob], nome, { type: 'image/png' })
    try { await navigator.share({ files: [file], title: 'Agenda técnica' }) } catch (_) { /* cancelado */ }
  }

  function baixar() {
    if (preview) baixarBlob(preview.blob, nomeArquivoAgenda(data))
  }
  function compartilhar() {
    if (preview) compartilharBlob(preview.blob, nomeArquivoAgenda(data))
  }

  // Card de uma visita só
  async function cardVisita(v, modo) {
    const blob = await gerarImagemVisita(v, logo)
    if (!blob) return setErro('Não foi possível gerar o card.')
    const nome = nomeArquivoAgenda(v.data, v.cliente)
    if (modo === 'compartilhar') compartilharBlob(blob, nome)
    else baixarBlob(blob, nome)
  }
  const podeCompartilhar = typeof navigator !== 'undefined' && navigator.canShare &&
    navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-2)' }}>
      <Nav />
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 24px' }}>

        {/* Cabeçalho */}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 20, paddingBottom: 18, borderBottom: '1px solid var(--border)' }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)' }}>Agenda técnica</h1>
            <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>{tituloData(data)}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setData(somarDias(data, -1))} style={btnSt('secondary')} aria-label="Dia anterior">‹</button>
            <input type="date" value={data} onChange={e => e.target.value && setData(e.target.value)} style={{ ...inputSt, width: 160 }} />
            <button onClick={() => setData(somarDias(data, 1))} style={btnSt('secondary')} aria-label="Próximo dia">›</button>
            <button onClick={() => setVerTecnicos(true)} style={btnSt('secondary')}>Técnicos</button>
            <button onClick={() => setForm({ ...VAZIO })} style={btnSt('yellow')}>+ Nova visita</button>
          </div>
        </div>

        {erro && <p style={{ fontSize: 13, color: 'var(--red)', background: 'var(--red-bg)', padding: '8px 12px', borderRadius: 'var(--radius)', marginBottom: 14 }}>{erro}</p>}

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 420px)', gap: 24, alignItems: 'start' }}>

          {/* Lista de visitas */}
          <div>
            {carregando && <p style={{ fontSize: 13, color: 'var(--text-2)' }}>Carregando…</p>}
            {!carregando && visitas.length === 0 && (
              <div style={{ background: '#fff', border: '1px dashed var(--border-2)', borderRadius: 'var(--radius-lg)', padding: 32, textAlign: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>Nenhuma visita neste dia</p>
                <p style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 14 }}>Cadastre as visitas e a imagem para o grupo é montada automaticamente.</p>
                <button onClick={() => setForm({ ...VAZIO })} style={btnSt('yellow')}>+ Nova visita</button>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {visitas.map(v => (
                <div key={v.id} style={{ background: '#fff', border: '1px solid var(--border)', borderLeft: '4px solid var(--gv-yellow)', borderRadius: 10, padding: '12px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{v.horario}</span>
                        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>{v.cliente}</span>
                        <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{v.local_saida === 'gvk' ? 'saída da GVK' : 'direto no cliente'}</span>
                      </div>
                      <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>{(v.tecnicos || []).join(', ')}{v.responsavel ? ` · resp. ${v.responsavel}` : ''}</p>
                      <p style={{ fontSize: 13, color: 'var(--text)', marginTop: 4 }}>{v.trabalho}</p>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        <Tag cor={v.material_separado ? 'green' : 'red'}>{v.material_separado ? 'Material separado' : 'Material não separado'}</Tag>
                        {v.levar_apr && <Tag>APR</Tag>}
                        {v.levar_nf && <Tag>NF</Tag>}
                        <Tag>{v.integracao ? 'Com integração' : 'Sem integração'}</Tag>
                      </div>
                      {v.obs && <p style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 8 }}>Obs.: {v.obs}</p>}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button onClick={() => cardVisita(v, 'baixar')} style={{ ...btnSt('primary'), padding: '5px 10px', fontSize: 12 }}>Baixar card</button>
                      {podeCompartilhar && (
                        <button onClick={() => cardVisita(v, 'compartilhar')} style={{ ...btnSt('secondary'), padding: '5px 10px', fontSize: 12 }}>Compartilhar</button>
                      )}
                      <button onClick={() => setForm({ ...VAZIO, ...v, responsavel: v.responsavel || '', obs: v.obs || '', tecnicos: v.tecnicos || [] })} style={{ ...btnSt('secondary'), padding: '5px 10px', fontSize: 12 }}>Editar</button>
                      <button onClick={() => excluir(v)} style={{ ...btnSt('danger'), padding: '5px 10px', fontSize: 12 }}>Excluir</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Prévia da imagem */}
          <div style={{ position: 'sticky', top: 76 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <button onClick={baixar} disabled={!preview} style={{ ...btnSt('primary'), flex: 1, justifyContent: 'center', opacity: preview ? 1 : .4, cursor: preview ? 'pointer' : 'not-allowed' }}>Baixar dia inteiro</button>
              {podeCompartilhar && (
                <button onClick={compartilhar} disabled={!preview} style={{ ...btnSt('secondary'), opacity: preview ? 1 : .4 }}>Compartilhar</button>
              )}
            </div>
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 10, maxHeight: 'calc(100vh - 150px)', overflowY: 'auto' }}>
              {preview
                ? <img src={preview.url} alt="Prévia da agenda" style={{ width: '100%', display: 'block', borderRadius: 6 }} />
                : <p style={{ fontSize: 12, color: 'var(--text-3)', padding: 24, textAlign: 'center' }}>A prévia da imagem aparece aqui.</p>}
            </div>
          </div>
        </div>
      </div>

      {form && (
        <Modal titulo={form.id ? 'Editar visita' : 'Nova visita'} onVoltar={() => setForm(null)}>
          <FormVisita inicial={form} tecnicos={tecnicos} clientes={clientes} onCancelar={() => setForm(null)} onSalvar={salvarVisita} />
        </Modal>
      )}
      {verTecnicos && (
        <GerenciarTecnicos tecnicos={tecnicos} onVoltar={() => setVerTecnicos(false)} onMudou={carregarCadastros} />
      )}
    </div>
  )
}

function Tag({ children, cor }) {
  const cores = {
    green: { bg: 'var(--green-bg)', fg: 'var(--green-text)' },
    red: { bg: 'var(--red-bg)', fg: 'var(--red-text)' },
  }
  const c = cores[cor] || { bg: 'var(--bg-3)', fg: 'var(--text-2)' }
  return <span style={{ fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 20, background: c.bg, color: c.fg }}>{children}</span>
}
