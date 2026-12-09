import React, { useEffect, useMemo, useState } from 'react'
import Nav from '../components/Nav'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

// ── Helpers ───────────────────────────────────────────────────────────────────
const cnpjFmt = c => (c || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
const dataBR = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—'
const num = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const cfopDe = (uf, st) => uf === 'SP' ? (st ? '5.405' : '5.102') : '—'

async function chamarOmie(body) {
  const { data, error } = await supabase.functions.invoke('omie', { body })
  if (error) {
    let msg = error.message
    try { msg = (await error.context.json()).erro || msg } catch (_) { /* mantém */ }
    throw new Error(msg)
  }
  if (data?.erro) throw new Error(data.erro)
  return data
}

// ── Estilos base (mesmo padrão da Agenda) ─────────────────────────────────────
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
})
const th = { textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '.04em', padding: '8px 10px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }
const td = { fontSize: 13, color: 'var(--text)', padding: '8px 10px', borderBottom: '1px solid var(--border)', verticalAlign: 'middle' }

function Tag({ children, cor }) {
  const cores = {
    green: { bg: 'var(--green-bg)', fg: 'var(--green-text)' },
    red: { bg: 'var(--red-bg)', fg: 'var(--red-text)' },
    yellow: { bg: 'var(--gv-yellow-lt)', fg: 'var(--gv-black)' },
  }
  const c = cores[cor] || { bg: 'var(--bg-3)', fg: 'var(--text-2)' }
  return <span style={{ fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 20, background: c.bg, color: c.fg, whiteSpace: 'nowrap' }}>{children}</span>
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function CotacaoOmie() {
  const { user } = useAuth()
  const [filiais, setFiliais] = useState([])
  const [filialId, setFilialId] = useState('')
  const [catalogo, setCatalogo] = useState([])        // linhas com produto embutido
  const [sel, setSel] = useState({})                  // codigo -> quantidade (string)
  const [busca, setBusca] = useState('')
  const [obs, setObs] = useState('')
  const [novoCodigo, setNovoCodigo] = useState('')
  const [buscandoCod, setBuscandoCod] = useState(false)
  const [historico, setHistorico] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [msg, setMsg] = useState(null)                // { tipo: 'ok'|'erro', texto }

  const filial = filiais.find(f => f.id === filialId)

  async function carregarFiliais() {
    const { data } = await supabase.from('cot_filiais').select('*').eq('ativo', true).order('cidade')
    setFiliais(data || [])
  }
  async function carregarCatalogo(id) {
    if (!id) { setCatalogo([]); return }
    const { data, error } = await supabase.from('cot_catalogo')
      .select('*, produto:cot_produtos(*)').eq('filial_id', id)
      .order('ultima_venda', { ascending: false, nullsFirst: false })
    if (error) setMsg({ tipo: 'erro', texto: 'Erro ao carregar o catálogo: ' + error.message })
    setCatalogo(data || [])
  }
  async function carregarHistorico() {
    const { data } = await supabase.from('cot_cotacoes')
      .select('*, filial:cot_filiais(cidade, cnpj)').order('created_at', { ascending: false }).limit(15)
    setHistorico(data || [])
  }

  useEffect(() => { carregarFiliais(); carregarHistorico() }, [])
  useEffect(() => { setSel({}); setBusca(''); setMsg(null); carregarCatalogo(filialId) }, [filialId])

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return catalogo
    return catalogo.filter(l => l.produto_codigo.toLowerCase().includes(q) || (l.produto?.descricao || '').toLowerCase().includes(q))
  }, [catalogo, busca])

  const selecionados = catalogo.filter(l => sel[l.produto_codigo] !== undefined)

  function alternar(l) {
    setSel(prev => {
      const n = { ...prev }
      if (n[l.produto_codigo] !== undefined) delete n[l.produto_codigo]
      else n[l.produto_codigo] = String(l.ultima_qtd || 1)
      return n
    })
  }

  // Adiciona um código ao catálogo da filial buscando no cadastro do Omie
  async function adicionarCodigo() {
    const codigo = novoCodigo.trim().toUpperCase()
    if (!codigo || !filialId) return
    if (catalogo.some(l => l.produto_codigo.toUpperCase() === codigo)) {
      setMsg({ tipo: 'erro', texto: `O código ${codigo} já está no catálogo desta filial.` }); return
    }
    setBuscandoCod(true); setMsg(null)
    try {
      let { data: prod } = await supabase.from('cot_produtos').select('*').ilike('codigo', codigo).maybeSingle()
      if (!prod) {
        const p = await chamarOmie({ acao: 'buscar_produto', codigo })
        if (p.inativo === 'S') throw new Error(`O produto ${p.codigo} está inativo no Omie.`)
        const ins = await supabase.from('cot_produtos').insert({
          codigo: p.codigo, descricao: p.descricao, ncm: p.ncm, omie_codigo_produto: p.omie_codigo_produto,
        }).select().single()
        if (ins.error) throw new Error(ins.error.message)
        prod = ins.data
      }
      const { error } = await supabase.from('cot_catalogo').insert({ filial_id: filialId, produto_codigo: prod.codigo })
      if (error) throw new Error(error.message)
      setNovoCodigo('')
      await carregarCatalogo(filialId)
      setSel(prev => ({ ...prev, [prod.codigo]: '1' }))
      setMsg({ tipo: 'ok', texto: `${prod.codigo} — ${prod.descricao} adicionado ao catálogo.` })
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e.message.includes('não cadastrado') || e.message.includes('Não existem')
        ? `Código ${codigo} não encontrado no Omie.` : e.message })
    }
    setBuscandoCod(false)
  }

  // Remove do catálogo da filial um código que foi adicionado à mão (sem histórico de compra)
  async function removerCodigo(l) {
    if (!window.confirm(`Remover ${l.produto_codigo} do catálogo de ${filial.cidade}?`)) return
    const { error } = await supabase.from('cot_catalogo').delete()
      .eq('filial_id', filialId).eq('produto_codigo', l.produto_codigo)
    if (error) return setMsg({ tipo: 'erro', texto: 'Não foi possível remover: ' + error.message })
    setSel(prev => { const n = { ...prev }; delete n[l.produto_codigo]; return n })
    // Se o produto não estiver em nenhuma outra filial, sai do cadastro do app também
    const { count } = await supabase.from('cot_catalogo').select('*', { count: 'exact', head: true }).eq('produto_codigo', l.produto_codigo)
    if (count === 0) await supabase.from('cot_produtos').delete().eq('codigo', l.produto_codigo)
    setMsg({ tipo: 'ok', texto: `${l.produto_codigo} removido do catálogo.` })
    carregarCatalogo(filialId)
  }

  async function alternarSt(l) {
    const novo = !l.produto.tem_st
    await supabase.from('cot_produtos').update({ tem_st: novo }).eq('codigo', l.produto_codigo)
    carregarCatalogo(filialId)
  }

  async function criarCotacao() {
    setMsg(null)
    const itens = selecionados.map(l => ({ codigo: l.produto_codigo, quantidade: Number(String(sel[l.produto_codigo]).replace(',', '.')) }))
    if (!itens.length) return setMsg({ tipo: 'erro', texto: 'Selecione pelo menos um item.' })
    if (itens.some(i => !(i.quantidade > 0))) return setMsg({ tipo: 'erro', texto: 'Confira as quantidades: todas precisam ser maiores que zero.' })
    if (filial.uf !== 'SP') return setMsg({ tipo: 'erro', texto: 'Por enquanto só filiais de SP.' })

    setEnviando(true)
    const { data: cot, error } = await supabase.from('cot_cotacoes').insert({
      filial_id: filialId, itens, observacao: obs.trim() || null, created_by: user?.id,
    }).select().single()
    if (error) { setEnviando(false); return setMsg({ tipo: 'erro', texto: 'Não foi possível salvar: ' + error.message }) }

    try {
      const r = await chamarOmie({ acao: 'criar_cotacao', id: cot.id })
      setMsg({ tipo: 'ok', texto: `Cotação nº ${r.numero} criada no Omie. Agora é só entrar nela e colocar os valores.` })
      setSel({}); setObs('')
    } catch (e) {
      setMsg({ tipo: 'erro', texto: 'O Omie recusou a cotação: ' + e.message })
    }
    setEnviando(false)
    carregarHistorico()
  }

  async function reenviar(c) {
    setMsg(null); setEnviando(true)
    try {
      const r = await chamarOmie({ acao: 'criar_cotacao', id: c.id })
      setMsg({ tipo: 'ok', texto: `Cotação nº ${r.numero} criada no Omie.` })
    } catch (e) {
      setMsg({ tipo: 'erro', texto: 'O Omie recusou a cotação: ' + e.message })
    }
    setEnviando(false)
    carregarHistorico()
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-2)' }}>
      <Nav />
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: '28px 24px' }}>

        {/* Cabeçalho */}
        <div style={{ marginBottom: 20, paddingBottom: 18, borderBottom: '1px solid var(--border)' }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)' }}>Cotação no Omie</h1>
          <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>Escolha a filial, marque os itens e a cotação é criada no Omie com preço provisório de R$ 0,01. Os preços reais e qualquer ajuste depois de criada são feitos direto no Omie.</p>
        </div>

        {msg && (
          <p style={{
            fontSize: 13, padding: '10px 12px', borderRadius: 'var(--radius)', marginBottom: 14,
            color: msg.tipo === 'ok' ? 'var(--green-text)' : 'var(--red)',
            background: msg.tipo === 'ok' ? 'var(--green-bg)' : 'var(--red-bg)',
          }}>{msg.texto}</p>
        )}

        {/* Filial */}
        <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '16px 18px', marginBottom: 16 }}>
          <label style={labelSt}>Filial (cliente)</label>
          <select value={filialId} onChange={e => setFilialId(e.target.value)} style={{ ...inputSt, maxWidth: 560 }}>
            <option value="">Selecione…</option>
            {filiais.map(f => (
              <option key={f.id} value={f.id}>{f.cidade} — {cnpjFmt(f.cnpj)} · {f.uf}</option>
            ))}
          </select>
          {filial && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, fontSize: 12, color: 'var(--text-2)' }}>
              <span>{filial.nome}</span>
              <span>· IE {filial.ie || '—'}</span>
              <Tag cor={filial.uf === 'SP' ? 'green' : 'red'}>{filial.uf === 'SP' ? 'Dentro de SP · CFOP 5.102 / 5.405 (ST)' : `Fora de SP (${filial.uf}) · ainda não liberado`}</Tag>
            </div>
          )}
        </div>

        {filial && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 340px)', gap: 16, alignItems: 'start' }}>

            {/* Catálogo */}
            <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
              <div style={{ display: 'flex', gap: 8, padding: '12px 14px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Filtrar por código ou descrição" style={{ ...inputSt, flex: '1 1 220px' }} />
                <div style={{ display: 'flex', gap: 6, flex: '1 1 260px' }}>
                  <input value={novoCodigo} onChange={e => setNovoCodigo(e.target.value)} onKeyDown={e => e.key === 'Enter' && adicionarCodigo()} placeholder="Código novo (busca no Omie)" style={inputSt} />
                  <button onClick={adicionarCodigo} disabled={buscandoCod || !novoCodigo.trim()} style={{ ...btnSt('secondary'), opacity: buscandoCod || !novoCodigo.trim() ? .5 : 1 }}>{buscandoCod ? 'Buscando…' : 'Adicionar'}</button>
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, width: 34 }}></th>
                      <th style={th}>Código</th>
                      <th style={th}>Descrição</th>
                      <th style={th}>CFOP</th>
                      <th style={th}>Última compra</th>
                      <th style={{ ...th, width: 90 }}>Qtd</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map(l => {
                      const on = sel[l.produto_codigo] !== undefined
                      return (
                        <tr key={l.produto_codigo} style={{ background: on ? 'var(--gv-yellow-lt)' : 'transparent' }}>
                          <td style={td}><input type="checkbox" checked={on} onChange={() => alternar(l)} style={{ cursor: 'pointer' }} /></td>
                          <td style={{ ...td, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer' }} onClick={() => alternar(l)}>{l.produto_codigo}</td>
                          <td style={{ ...td, cursor: 'pointer' }} onClick={() => alternar(l)}>{l.produto?.descricao}</td>
                          <td style={td}>
                            <button onClick={() => alternarSt(l)} title="Clique para marcar/desmarcar ST (substituição tributária)" style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                              <Tag cor={l.produto?.tem_st ? 'yellow' : undefined}>{cfopDe(filial.uf, l.produto?.tem_st)}{l.produto?.tem_st ? ' · ST' : ''}</Tag>
                            </button>
                          </td>
                          <td style={{ ...td, fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                            {l.ultima_venda ? `${dataBR(l.ultima_venda)} · ${num(l.ultima_qtd)} un · ${l.vezes}x` : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <Tag cor="yellow">adicionado</Tag>
                                <button onClick={() => removerCodigo(l)} title="Remover do catálogo" style={{ background: 'none', border: 'none', color: 'var(--red)', fontSize: 12, cursor: 'pointer', padding: 0 }}>Remover</button>
                              </span>
                            )}
                          </td>
                          <td style={td}>
                            {on && (
                              <input value={sel[l.produto_codigo]} onChange={e => setSel(prev => ({ ...prev, [l.produto_codigo]: e.target.value }))}
                                inputMode="decimal" style={{ ...inputSt, padding: '5px 8px', width: 70 }} />
                            )}
                          </td>
                        </tr>
                      )
                    })}
                    {visiveis.length === 0 && (
                      <tr><td colSpan={6} style={{ ...td, color: 'var(--text-3)', textAlign: 'center', padding: 24 }}>Nenhum item.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Resumo */}
            <div style={{ position: 'sticky', top: 76, background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '16px 18px' }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>Itens da cotação ({selecionados.length})</h2>
              {selecionados.length === 0 && <p style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 12 }}>Marque os itens na lista.</p>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                {selecionados.map(l => (
                  <div key={l.produto_codigo} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><b>{l.produto_codigo}</b> {l.produto?.descricao}</span>
                    <span style={{ flexShrink: 0, color: 'var(--text-2)' }}>{sel[l.produto_codigo]} un</span>
                  </div>
                ))}
              </div>
              <label style={labelSt}>Observação (opcional)</label>
              <textarea value={obs} onChange={e => setObs(e.target.value)} rows={3} placeholder="Em branco = usa o texto padrão da última proposta desse cliente" style={{ ...inputSt, resize: 'vertical', marginBottom: 12 }} />
              <button onClick={criarCotacao} disabled={enviando || !selecionados.length}
                style={{ ...btnSt('yellow'), width: '100%', justifyContent: 'center', opacity: enviando || !selecionados.length ? .5 : 1 }}>
                {enviando ? 'Criando no Omie…' : 'Criar cotação no Omie'}
              </button>
            </div>
          </div>
        )}

        {/* Histórico */}
        <div style={{ marginTop: 24 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>Últimas cotações geradas</h2>
          <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
            {historico.length === 0 && <p style={{ padding: 16, fontSize: 12, color: 'var(--text-3)' }}>Nenhuma ainda.</p>}
            {historico.map((c, i) => (
              <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 14px', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{c.filial?.cidade}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-2)' }}> · {(c.itens || []).length} itens · {new Date(c.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  {c.status === 'erro' && <p style={{ fontSize: 12, color: 'var(--red)', marginTop: 2 }}>{c.erro}</p>}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                  {c.status === 'enviada' && <Tag cor="green">Omie nº {c.omie_numero}</Tag>}
                  {c.status === 'erro' && <><Tag cor="red">Erro</Tag><button onClick={() => reenviar(c)} disabled={enviando} style={{ ...btnSt('secondary'), padding: '4px 10px', fontSize: 12 }}>Tentar de novo</button></>}
                  {c.status === 'rascunho' && <Tag>Não enviada</Tag>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
