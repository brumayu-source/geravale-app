// ============================================================
// Gera a imagem (PNG) da agenda técnica do dia — desenhada em canvas,
// sem dependências externas.
// ============================================================

const W = 720          // largura lógica
const SCALE = 2        // imagem final = 1440px de largura
const PAD = 28
const CARD_PAD = 18
const LABEL_W = 118
const FONT = 'Helvetica, Arial, sans-serif'

const C = {
  yellow: '#EAB008',
  yellowLt: '#FEF3C7',
  black: '#231F20',
  gray: '#58595B',
  grayLt: '#8A8B8D',
  line: '#E2E2E2',
  bg: '#F4F4F4',
  white: '#FFFFFF',
  green: '#15803D',
  red: '#B91C1C',
}

const DIAS_CURTOS = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO']

function dataCurta(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return `${DIAS_CURTOS[dt.getDay()]} ${d}/${m}`
}

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

export function tituloData(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return `${DIAS[dt.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

function quebrarLinhas(ctx, texto, largura) {
  const linhas = []
  for (const paragrafo of String(texto || '').split('\n')) {
    const palavras = paragrafo.split(/\s+/).filter(Boolean)
    if (palavras.length === 0) { linhas.push(''); continue }
    let atual = ''
    for (const p of palavras) {
      const teste = atual ? atual + ' ' + p : p
      if (ctx.measureText(teste).width <= largura) { atual = teste; continue }
      if (atual) linhas.push(atual)
      // palavra maior que a largura: quebra no caractere
      let resto = p
      while (ctx.measureText(resto).width > largura && resto.length > 1) {
        let i = resto.length
        while (i > 1 && ctx.measureText(resto.slice(0, i)).width > largura) i--
        linhas.push(resto.slice(0, i))
        resto = resto.slice(i)
      }
      atual = resto
    }
    if (atual) linhas.push(atual)
  }
  return linhas
}

function linhasDaVisita(v) {
  const levar = [v.levar_apr && 'APR', v.levar_nf && 'NF'].filter(Boolean)
  const rows = [
    { label: 'Técnicos', valor: (v.tecnicos || []).join(', ') || '—' },
    { label: 'Saída', valor: v.local_saida === 'gvk' ? 'Da GVK' : 'Direto no cliente' },
    { label: 'Responsável', valor: v.responsavel || '—' },
    { label: 'Serviço', valor: v.trabalho || '—' },
    { label: 'Material', valor: v.material_separado ? 'Separado no estoque' : 'Não separado', cor: v.material_separado ? C.green : C.red },
    { label: 'Levar', valor: levar.length ? levar.join(' + ') + ' (retirar no ADM)' : 'Nada' },
    { label: 'Integração', valor: v.integracao ? 'Sim' : 'Não', cor: v.integracao ? C.black : C.gray },
  ]
  if (v.obs && v.obs.trim()) rows.push({ label: 'Obs.', valor: v.obs.trim() })
  return rows
}

// Desenha (ou só mede, se draw=false) e devolve a altura total
function layout(ctx, data, visitas, logo, draw, soCard = false) {
  let y = 0

  // ── Cabeçalho ──
  if (draw) {
    ctx.fillStyle = C.yellow
    ctx.fillRect(0, 0, W, 8)
  }
  if (soCard) {
    y = 8 + 20
  } else {
  y = 8 + 26
  if (draw && logo) {
    const h = 30
    const w = (logo.width / logo.height) * h
    ctx.drawImage(logo, W - PAD - w, y - 4, w, h)
  }
  if (draw) {
    ctx.fillStyle = C.black
    ctx.font = `bold 26px ${FONT}`
    ctx.textBaseline = 'top'
    ctx.fillText('AGENDA TÉCNICA', PAD, y)
    ctx.fillStyle = C.gray
    ctx.font = `16px ${FONT}`
    ctx.fillText(`${tituloData(data)}  ·  ${visitas.length} ${visitas.length === 1 ? 'visita' : 'visitas'}`, PAD, y + 34)
  }
  y += 34 + 20 + 22
  }

  // ── Cards ──
  const valorW = W - PAD * 2 - CARD_PAD * 2 - LABEL_W
  for (const v of visitas) {
    const cardTop = y
    const headerH = 52
    let cy = cardTop + headerH + 12

    ctx.font = `15px ${FONT}`
    const rows = linhasDaVisita(v).map(r => {
      ctx.font = `15px ${FONT}`
      return { ...r, linhas: quebrarLinhas(ctx, r.valor, valorW) }
    })

    const rowsLayout = []
    for (const r of rows) {
      const h = Math.max(1, r.linhas.length) * 21 + 12
      rowsLayout.push({ ...r, y: cy, h })
      cy += h
    }
    const cardH = cy - cardTop + 8

    if (draw) {
      // corpo
      ctx.fillStyle = C.white
      ctx.strokeStyle = C.line
      ctx.lineWidth = 1
      roundRect(ctx, PAD, cardTop, W - PAD * 2, cardH, 10)
      ctx.fill(); ctx.stroke()

      // faixa do cliente
      ctx.save()
      roundRect(ctx, PAD, cardTop, W - PAD * 2, cardH, 10)
      ctx.clip()
      ctx.fillStyle = C.black
      ctx.fillRect(PAD, cardTop, W - PAD * 2, headerH)
      ctx.fillStyle = C.yellow
      ctx.fillRect(PAD, cardTop, 6, headerH)
      ctx.restore()

      // horário (direita)
      ctx.textBaseline = 'middle'
      ctx.font = `bold 22px ${FONT}`
      const hor = v.horario
      const horW = ctx.measureText(hor).width
      ctx.fillStyle = C.yellow
      ctx.fillText(hor, W - PAD - CARD_PAD - horW, cardTop + headerH / 2)

      // data (antes do horário) e cliente (esquerda, corta se for longo)
      const dataTxt = dataCurta(v.data || data) + '  ·  '
      ctx.font = `bold 17px ${FONT}`
      const dataW = ctx.measureText(dataTxt).width
      ctx.fillStyle = C.yellowLt
      ctx.fillText(dataTxt, W - PAD - CARD_PAD - horW - dataW, cardTop + headerH / 2)

      ctx.font = `bold 20px ${FONT}`
      ctx.fillStyle = C.white
      let nome = (v.cliente || '').toUpperCase()
      const maxNome = W - PAD * 2 - CARD_PAD * 2 - horW - dataW - 16
      while (ctx.measureText(nome).width > maxNome && nome.length > 3) nome = nome.slice(0, -2)
      if (nome !== (v.cliente || '').toUpperCase()) nome = nome.trimEnd() + '…'
      ctx.fillText(nome, PAD + CARD_PAD, cardTop + headerH / 2)

      // linhas
      ctx.textBaseline = 'top'
      rowsLayout.forEach((r, i) => {
        if (i > 0) {
          ctx.strokeStyle = C.line
          ctx.beginPath()
          ctx.moveTo(PAD + CARD_PAD, r.y - 1)
          ctx.lineTo(W - PAD - CARD_PAD, r.y - 1)
          ctx.stroke()
        }
        ctx.font = `bold 12px ${FONT}`
        ctx.fillStyle = C.grayLt
        ctx.fillText(r.label.toUpperCase(), PAD + CARD_PAD, r.y + 9)
        ctx.font = `${r.cor ? 'bold ' : ''}15px ${FONT}`
        ctx.fillStyle = r.cor || C.black
        r.linhas.forEach((ln, j) => ctx.fillText(ln, PAD + CARD_PAD + LABEL_W, r.y + 6 + j * 21))
      })
    }

    y = cardTop + cardH + 16
  }

  // ── Rodapé ──
  y += 4
  if (soCard && logo) {
    if (draw) {
      const h = 22
      const w = (logo.width / logo.height) * h
      ctx.drawImage(logo, W - PAD - w, y - 4, w, h)
    }
  }
  if (draw) {
    ctx.textBaseline = 'top'
    ctx.font = `12px ${FONT}`
    ctx.fillStyle = C.grayLt
    ctx.fillText(soCard ? 'Agenda técnica · Gera Vale Kompressoren' : 'Gera Vale Kompressoren', PAD, y)
  }
  y += 12 + PAD
  return y
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function carregarImagem(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

// Retorna um Blob PNG da agenda
export async function gerarImagemAgenda(data, visitas, logoSrc, soCard = false) {
  const logo = await carregarImagem(logoSrc)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')

  const altura = layout(ctx, data, visitas, logo, false, soCard)
  canvas.width = W * SCALE
  canvas.height = Math.ceil(altura * SCALE)
  ctx.scale(SCALE, SCALE)
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, altura)
  layout(ctx, data, visitas, logo, true, soCard)

  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
}

// Imagem de uma visita só (um card)
export function gerarImagemVisita(visita, logoSrc) {
  return gerarImagemAgenda(visita.data, [visita], logoSrc, true)
}

export function nomeArquivoAgenda(data, cliente) {
  const [y, m, d] = data.split('-')
  const slug = cliente
    ? '-' + cliente.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    : ''
  return `agenda-tecnica-${d}-${m}-${y}${slug}.png`
}
