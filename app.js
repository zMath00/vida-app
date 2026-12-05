/* Vida — app pessoal. Dados no repositório privado (GitHub), cópia local para funcionar sem internet. */
'use strict';
(() => {
// ---------- utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl = n => (n == null || isNaN(n)) ? '—' : 'R$ ' + Number(n).toLocaleString('pt-BR', {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2});
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return isoDate(d); };
const monthOf = s => s.slice(0, 7);
const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const dateLong = s => { const d = parseD(s); return `${['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'][d.getDay()]}, ${d.getDate()} de ${MES[d.getMonth()]}`; };
const dateShort = s => { const d = parseD(s); return `${d.getDate()}/${pad(d.getMonth() + 1)}`; };
const num = v => { if (v == null || v === '') return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? null : n; };
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
             set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }

// ---------- repositório (GitHub) ----------
const conn = () => ls.get('vida:conn', null);
const b64enc = s => { const b = new TextEncoder().encode(s); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(x); };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
async function gh(path, opts = {}) {
  const c = conn();
  const r = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${path}` + (opts.method ? '' : `?ref=${c.branch || 'main'}&t=${Date.now()}`), {
    method: opts.method || 'GET', cache: 'no-store',
    headers: {Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'},
    body: opts.body ? JSON.stringify(opts.body) : undefined});
  return r;
}
async function remoteGet(path) {
  const r = await gh(path);
  if (r.status === 404) return {data: null, sha: null};
  if (!r.ok) throw new Error('GitHub ' + r.status);
  const j = await r.json();
  return {data: JSON.parse(b64dec(j.content)), sha: j.sha};
}
// junta duas versões: listas com id viram a união (a mais recente de cada item vence), objetos são juntados por chave
function merge(local, remote) {
  if (remote == null) return local; if (local == null) return remote;
  if (Array.isArray(local) && Array.isArray(remote)) {
    if (!local.every(x => x && x.id) || !remote.every(x => x && x.id)) return local;
    const m = new Map(); remote.forEach(x => m.set(x.id, x));
    local.forEach(x => { const o = m.get(x.id); m.set(x.id, !o || (x.u || 0) >= (o.u || 0) ? x : o); });
    const gone = new Set([...(local._del || [])]);
    return [...m.values()].filter(x => !gone.has(x.id) && !x.del);
  }
  if (typeof local === 'object' && typeof remote === 'object' && !Array.isArray(local) && !Array.isArray(remote)) {
    if ('u' in local || 'u' in remote) { if ((local.u || 0) < (remote.u || 0)) return remote; }
    const out = {...remote}; for (const k of Object.keys(local)) out[k] = merge(local[k], remote[k]); return out;
  }
  return local;
}
const files = {}; // path -> {data, sha, dirty, msgs}
const fkey = p => 'vida:f:' + p;
function fileLoadLocal(path) { if (!files[path]) files[path] = ls.get(fkey(path), {data: null, sha: null, dirty: false, msgs: []}); return files[path]; }
function persist(path) { ls.set(fkey(path), files[path]); }
async function fetchFile(path, def) {
  const f = fileLoadLocal(path);
  if (conn() && navigator.onLine) {
    try {
      const r = await remoteGet(path);
      if (r.data != null) { f.data = f.dirty ? merge(f.data, r.data) : r.data; f.sha = r.sha; }
    } catch (e) { setSync('erro', 'Sem conexão com o GitHub'); }
  }
  if (f.data == null && def != null) f.data = structuredClone(def);
  persist(path); return f.data;
}
function data(path, def) { const f = fileLoadLocal(path); if (f.data == null && def != null) { f.data = structuredClone(def); persist(path); } return f.data; }
let pushTimer = null;
function save(path, msg) {
  const f = fileLoadLocal(path); f.dirty = true; if (msg && !f.msgs.includes(msg)) f.msgs.push(msg); persist(path);
  setSync('pendente', 'Alterações a enviar');
  clearTimeout(pushTimer); pushTimer = setTimeout(pushAll, 1500);
}
let pushing = false;
async function pushAll() {
  if (pushing || !conn() || !navigator.onLine) { if (!conn()) setSync('local', 'Só neste aparelho'); return; }
  pushing = true;
  try {
    for (const path of Object.keys(files)) {
      const f = files[path]; if (!f.dirty) continue;
      const msg = (f.msgs.slice(0, 3).join('; ') || 'atualiza ' + path).slice(0, 120);
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await gh(path, {method: 'PUT', body: {message: msg, content: b64enc(JSON.stringify(f.data, null, 1) + '\n'), sha: f.sha || undefined, branch: conn().branch || 'main'}});
        if (r.ok) { const j = await r.json(); f.sha = j.content.sha; f.dirty = false; f.msgs = []; persist(path); break; }
        if (r.status === 409 || r.status === 422) { const rm = await remoteGet(path); f.data = merge(f.data, rm.data); f.sha = rm.sha; continue; }
        if (r.status === 401 || r.status === 403) { setSync('erro', 'Chave sem permissão: confira em Ajustes'); pushing = false; return; }
        throw new Error('GitHub ' + r.status);
      }
    }
    setSync('ok', 'Sincronizado');
  } catch (e) { setSync('erro', 'Não enviou ainda: tenta de novo sozinho'); setTimeout(pushAll, 30000); }
  pushing = false;
}
let syncState = {s: 'ok', t: ''};
function setSync(s, t) { syncState = {s, t}; const el = $('#sync'); if (el) el.innerHTML = syncHtml(); }
const syncHtml = () => `<span class="dot" style="background:${{ok: '#fff', pendente: '#FDE68A', erro: '#FCA5A5', local: '#E5E7EB'}[syncState.s]}"></span>${esc(syncState.t || (conn() ? 'Sincronizado' : 'Só neste aparelho'))}`;
window.addEventListener('online', pushAll);

// ---------- dados padrão (sem conexão ainda) ----------
const DEF_CFG = {renda: {valor: 0, diaSalario: 5}, cartao: {limite: 0, fecha: 1, vence: 10}, corteGasto: 150, habitos: [], categorias: ['Comer fora','Mercado','Transporte','Apostas','Lazer','Assinaturas','Contas','Saúde','Pessoas','Compras','Outros'],
  limites: [], assinaturas: [], parcelas: [], emprestimos: [], metas: [], antimetas: [], decisoes: [], naoSugerir: [], links: {claude: 'https://claude.ai/new'}};
const DEF_TREINO = {plano: null, registros: []};
const P = {banco: 'data/banco.json', estudo: 'data/estudo.json', cfg: 'data/config.json', treino: 'data/treino.json', caixa: 'data/caixa.json', dias: m => `data/dias/${m}.json`, fin: m => `data/financas/${m}.json`};
const cfg = () => data(P.cfg, DEF_CFG);
const treino = () => data(P.treino, DEF_TREINO);
const caixa = () => data(P.caixa, {itens: []});
const habs = () => (cfg().habitos || []).filter(h => !h.del);
const estudo = () => data(P.estudo, null);
const banco = () => data(P.banco, null);
const quando = iso => { if (!iso) return ''; const d = new Date(iso); return `${d.getDate()}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const diasM = m => data(P.dias(m), {dias: {}});
const finM = m => data(P.fin(m), {saldoConta: null, faturaAberta: null, lancamentos: []});
function dia(d) {
  const f = diasM(monthOf(d));
  if (!f.dias[d]) {
    const ontem = getDia(addDays(d, -1));
    const herdadas = (ontem?.prioridades || []).filter(p => p.texto && !p.feito).map(p => ({id: uid('p'), texto: p.texto, feito: false, ontem: true}));
    const base = herdadas.slice(0, 3); while (base.length < 3) base.push({id: uid('p'), texto: '', feito: false});
    f.dias[d] = {checkin: {}, frase: '', prioridades: base, habitos: {}, estudo: {}, noite: {}, u: Date.now()};
  }
  return f.dias[d];
}
const getDia = d => (fileLoadLocal(P.dias(monthOf(d))).data || {dias: {}}).dias?.[d] || null;
const saveDia = (d, msg) => { dia(d).u = Date.now(); save(P.dias(monthOf(d)), msg || `dia ${dateShort(d)}`); };

// ---------- regras de dinheiro ----------
const GATE = ['BRASIL PAY','VOLNA','KYRO','ALTUS','PLAZIA','M4 PRODUTOS','ROVENA','NORTE BRASIL PAGO','ZALVORYXA','SITREX','EATM','PAYTRIX','PAGUE JA','ALTIVA','MB SERVICOS','AKIN','BETFAIR','GAMING','SPRBT','HS DO BRASIL','MAX BR','PAYPAG','WLB','AVENOR','REALIZE','VELOXPAY','VELOZAPIX','TRON GEST','ALM TECH','2S SOL','LASTLINK','MARKETPLACE ATIVO','PAGGONOW','MMD TEC','ONEKEY','PS TECNOLOGIA','BFINITY','EBANX'];
function categorize(tipo, origem, v) {
  const O = origem.toUpperCase();
  if (O.includes('FATURA')) return ['Fatura do cartão', 'pagamento'];
  if (O.includes('BULLLA')) return ['Empréstimo', 'entrada'];
  if (GATE.some(g => O.includes(g))) return ['Apostas', v < 0 ? 'saida' : 'entrada'];
  if (tipo === 'TED recebido') return ['Renda', 'entrada'];
  if (v > 0) return ['Recebido', 'entrada'];
  if (/BRB MOB|UBER|99 TECNOLOGIA|PARKING/.test(O)) return ['Transporte', 'saida'];
  if (/99 FOOD|IFOOD|IFD\*/.test(O)) return ['Comer fora', 'saida'];
  if (/DROGA|FARM/.test(O)) return ['Saúde', 'saida'];
  if (/ATACAD|PAO DE ACUCAR|MERCADO|SUPERMERC/.test(O)) return ['Mercado', 'saida'];
  if (tipo === 'Compra realizada') return ['Comer fora', 'saida'];
  if (/PICPAY MAIS|GOOGLE|ANTHROPIC|ELEVENLABS|GRAN/.test(O)) return ['Assinaturas', 'saida'];
  return ['Pessoas', 'saida'];
}
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
async function hash(s) { const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 10); }
async function importCSV(text) {
  const rows = parseCSV(text.replace(/^﻿/, '')); const head = rows.shift().map(h => h.trim().toLowerCase());
  const ix = n => head.findIndex(h => h.startsWith(n));
  const [iD, iH, iT, iO, iV, iF] = ['data', 'hora', 'tipo', 'origem', 'valor', 'forma'].map(ix);
  if (iD < 0 || iV < 0) throw new Error('Não reconheci o formato. Use o CSV do extrato do PicPay.');
  let n = 0; const months = new Set();
  for (const r of rows) {
    const d = r[iD]?.trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const tipo = r[iT] || '', origem = r[iO] || '', raw = r[iV] || '';
    const v = Number(raw.replace(/R\$|\s/g, '').replace('−', '-').replace(/\./g, '').replace(',', '.'));
    if (isNaN(v)) continue;
    const O = origem.toUpperCase(); if (/cofrinho/i.test(tipo) || O.includes('COFRINHO')) continue;
    const self = (cfg().titular || '').toUpperCase(); if (self && O.includes(self)) continue;
    const [cat, t] = categorize(tipo, origem, v); if (cat === 'Assinaturas') continue;
    const id = 'csv-' + await hash(d + (r[iH] || '') + raw + origem);
    const f = finM(monthOf(d)); if (f.lancamentos.some(x => x.id === id)) continue;
    const forma = (r[iF] || '').includes('cartão') ? 'Crédito' : tipo === 'Compra realizada' ? 'Débito' : 'Pix';
    f.lancamentos.push({id, data: d, hora: r[iH] || '', desc: (origem || tipo).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).slice(0, 40), valor: Math.abs(v), tipo: t, cat, forma, origem: 'extrato', u: Date.now()});
    months.add(monthOf(d)); n++;
  }
  months.forEach(m => save(P.fin(m), `financas: importa extrato (${n} lançamentos)`));
  return n;
}
const gastosMes = m => finM(m).lancamentos.filter(l => l.tipo === 'saida' && !l.del);
const somaCat = (m, cat) => gastosMes(m).filter(l => l.cat === cat).reduce((a, l) => a + l.valor, 0);
function proximoSalario(d) { const dia = cfg().renda.diaSalario || 5; const x = parseD(d); let p = new Date(x.getFullYear(), x.getMonth(), dia); if (p <= x) p = new Date(x.getFullYear(), x.getMonth() + 1, dia); return isoDate(p); }
const diasAte = (a, b) => Math.max(1, Math.round((parseD(b) - parseD(a)) / 864e5));
// próxima fatura do cartão (estimada): compras no crédito desde o último fechamento + parcelas do mês + assinaturas cobradas no cartão
function faturaProx() {
  const c = cfg(), fecha = c.cartao.fecha || 1, vDia = c.cartao.vence || 10, t = parseD(today());
  let close = new Date(t.getFullYear(), t.getMonth(), fecha); if (close < t) close = new Date(t.getFullYear(), t.getMonth() + 1, fecha);
  const prev = new Date(close.getFullYear(), close.getMonth() - 1, fecha);
  let venc = new Date(close.getFullYear(), close.getMonth(), vDia); if (venc <= close) venc = new Date(close.getFullYear(), close.getMonth() + 1, vDia);
  const ini = isoDate(prev), fim = isoDate(close), vence = isoDate(venc), vm = monthOf(vence), m = monthOf(today());
  const compras = [...new Set([monthOf(ini), monthOf(fim)])].flatMap(mm => finM(mm).lancamentos)
    .filter(l => !l.del && l.tipo === 'saida' && l.forma === 'Crédito' && l.data > ini && l.data <= fim).reduce((a, l) => a + l.valor, 0);
  const parcelas = c.parcelas.filter(p => p.restantes > 0 && p.ultima >= vm && monthsBetween(m, vm) <= p.restantes).reduce((a, p) => a + p.valor, 0);
  const assin = c.assinaturas.filter(s => !s.del && s.forma !== 'Pix' && s.dia).reduce((a, s) => {
    const hits = [prev, close].map(d => isoDate(new Date(d.getFullYear(), d.getMonth(), s.dia))).filter(x => x > ini && x <= fim);
    return a + (hits.length ? s.valor : 0);
  }, 0);
  return {total: compras + parcelas + assin, compras, parcelas, assin, vence, fecha: fim};
}
// limite do cartão em uso (o banco chama de "a pagar"; inclui parcelas futuras)
const limiteUsado = () => banco()?.cartoes?.[0]?.aPagar ?? finM(monthOf(today())).faturaAberta;
function livreInfo() {
  const m = monthOf(today()), f = finM(m);
  if (f.saldoConta == null) return null;
  const ps = proximoSalario(today());
  // fatura que só vence depois do próximo salário não sai do dinheiro de agora
  const fp = faturaProx();
  const depois = fp.vence > ps;
  const livre = f.saldoConta - (depois ? 0 : fp.total);
  return {livre, ps, porDia: livre / diasAte(today(), ps), faturaDepois: depois ? fp.vence : null};
}
function dividas() {
  const c = cfg(); let restante = 0, pago = 0, conhecido = true;
  c.emprestimos.forEach(e => { if (e.parcela && e.total) { restante += e.parcela * (e.total - (e.pagas || 0)); pago += e.parcela * (e.pagas || 0); } else { conhecido = false; restante += e.recebido; } });
  c.parcelas.forEach(p => { restante += p.valor * p.restantes; });
  return {restante, pago, conhecido};
}

// ---------- treino ----------
function planoHoje(d = today()) {
  const p = treino().plano; if (!p) return null;
  const sem = Math.floor((parseD(d) - parseD(p.inicio)) / (7 * 864e5)) + 1;
  const key = p.semana[String(parseD(d).getDay())] || null;
  const fase = p.fases.find(f => sem >= f.de && sem <= f.ate) || null;
  return {sem, key, t: key ? p.treinos[key] : null, fase, antes: d < p.inicio, fim: sem > p.semanas};
}
const regs = () => treino().registros.filter(r => !r.del).sort((a, b) => a.data < b.data ? 1 : -1);
const ultimaCarga = nome => { for (const r of regs()) { const e = (r.ex || []).find(x => x.n === nome && x.carga != null); if (e) return e; } return null; };
function treinosSemana() { const d = parseD(today()); const seg = addDays(today(), -((d.getDay() + 6) % 7)); return regs().filter(r => r.data >= seg && r.treino !== 'extra').length; }

// ---------- streak de hábitos ----------
function streak(hid) { let d = today(), n = 0; if (!getDia(d)?.habitos?.[hid]) d = addDays(d, -1); while (getDia(d)?.habitos?.[hid]) { n++; d = addDays(d, -1); } return n; }
function mediaSono() { const v = []; for (let i = 1; i <= 7; i++) { const h = sonoH(getDia(addDays(today(), -i))?.checkin); if (h) v.push(h); } return v.length ? v.reduce((a, b) => a + b) / v.length : null; }
function sonoH(c) { if (!c?.dormiu || !c?.acordou) return null; const [a, b] = c.dormiu.split(':').map(Number), [x, y] = c.acordou.split(':').map(Number); let m = (x * 60 + y) - (a * 60 + b); if (m < 0) m += 1440; return m / 60; }
const hm = h => `${Math.floor(h)}h${pad(Math.round((h % 1) * 60))}`;

// ---------- pedir ajuda ao Claude ----------
function resumo(tab) {
  const t = today(), d = getDia(t) || {}, c = cfg(), m = monthOf(t), L = [`Resumo do meu app (${dateShort(t)}), aba ${tab}:`];
  if (tab === 'hoje') { L.push(`Prioridades: ${(d.prioridades || []).filter(p => p.texto).map(p => (p.feito ? '[x] ' : '[ ] ') + p.texto).join('; ') || 'nenhuma'}`);
    const s = sonoH(d.checkin); L.push(`Sono: ${s ? hm(s) : '—'} · energia ${d.checkin?.energia || '—'}/5`);
    L.push(`Hábitos: ${habs().map(h => `${h.nome} ${d.habitos?.[h.id] ? 'feito' : 'não'} (${streak(h.id)} dias)`).join('; ')}`);
    const e = estudo(); if (e) { L.push(`Estudo hoje (Base PRF): ${(e.agenda?.[t] || []).map(x => (x.feito ? '[x] ' : '[ ] ') + x.c).join('; ') || 'nada'}`); L.push(`Semana: ${e.semana?.feitos}/${e.semana?.previstos} blocos · teoria ${e.progresso?.pct}% · erros para revisar hoje ${e.erros?.revisarHoje}`); } }
  if (tab === 'treino') { const ph = planoHoje(); L.push(`Plano: ${treino().plano?.nome || '—'}, semana ${ph?.sem} (${ph?.fase?.nome || ''})`); L.push(`Treinos nesta semana: ${treinosSemana()} de 5`);
    regs().slice(0, 6).forEach(r => L.push(`${dateShort(r.data)} ${r.nome || r.treino}: ${(r.ex || []).filter(e => e.carga != null).map(e => `${e.n} ${e.carga}kg x${e.reps || '?'}`).join(', ')} · sobraram ${r.sobra ?? '—'} · cansaço ${r.cansaco ?? '—'}`)); }
  if (tab === 'dinheiro') { const f = finM(m); const li = livreInfo(); L.push(`Renda: ${brl(c.renda.valor)} (dia ${c.renda.diaSalario}). Na conta: ${brl(f.saldoConta)}. Limite usado no cartão: ${brl(limiteUsado())}. Próxima fatura (estimada): ${brl(faturaProx().total)}, vence ${dateShort(faturaProx().vence)}.${banco() ? ` Pelo banco (${quando(banco().atualizado)}): guardado ${brl(banco().totais.guardado)}, empréstimos devendo ${brl(banco().totais.emprestimosDevendo)}.` : ''} Livre: ${li ? brl(li.livre) : '—'}`);
    c.limites.forEach(l => L.push(`${l.cat}: ${brl(somaCat(m, l.cat))} de ${brl(l.teto)}`));
    const dv = dividas(); L.push(`Dívidas restantes: ${brl(dv.restante)}${dv.conhecido ? '' : ' (estimativa)'}`);
    L.push(`Últimos lançamentos: ${gastosMes(m).slice(-10).map(l => `${dateShort(l.data)} ${l.desc} ${brl(l.valor)} (${l.cat}, ${l.forma})`).join('; ')}`); }
  if (tab === 'rumo') { c.metas.forEach(mt => L.push(`Meta: ${mt.nome} · ${metaPct(mt).txt}`)); L.push(`Anti-metas: ${c.antimetas.map(a => a.texto).join('; ')}`); c.decisoes.slice(-5).forEach(x => L.push(`Decisão ${x.data}: ${x.titulo}`)); }
  L.push('', 'Minha pergunta: ');
  return L.join('\n');
}
async function pedirAjuda(tab) {
  const txt = resumo(tab);
  try { await navigator.clipboard.writeText(txt); toast('Resumo copiado. Cole na conversa do Claude.'); }
  catch { prompt('Copie o resumo:', txt); }
  window.open(cfg().links?.claude || 'https://claude.ai/new', '_blank', 'noopener');
}
const helpBtn = (tab, what) => `<button class="help" data-act="ajuda" data-tab="${tab}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--acc);flex:none" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/></svg><span><b>Pedir ajuda ao Claude</b><span class="small">Copia um resumo ${what} e abre o Claude</span></span></button>`;
const gear = `<button class="icon-btn" data-act="go" data-to="ajustes" aria-label="Ajustes"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>`;
const banner = (title, sub, extra = '') => `<header class="banner"><div><p>${esc(sub)}</p><h1>${esc(title)}</h1><div class="sync" id="sync">${syncHtml()}</div></div><div style="display:flex;gap:8px">${extra}${gear}</div></header>`;

function estudoCard(t) {
  const e = estudo(), c = cfg(), hm2 = m => `${Math.floor(m / 60)}h${pad(m % 60)}`;
  const link = `<a class="btn" href="${esc(c.links?.estudos || '#')}" target="_blank" rel="noopener" style="background:#FACC15;color:#1A1400;display:grid;place-items:center;text-decoration:none">Abrir Base PRF</a>`;
  if (!e) return `<span class="label" style="color:#BFDBFE">Estudo de hoje</span><p style="margin:0">Os dados do Base PRF chegam aqui toda noite.</p>${link}`;
  const hoje = e.agenda?.[t] || [];
  const upd = e.atualizado ? new Date(e.atualizado) : null;
  return `<div class="row"><span class="label" style="color:#BFDBFE">Estudo de hoje · Base PRF</span><span class="small" style="color:#BFDBFE">${upd ? 'atualizado ' + dateShort(isoDate(upd)) + ' ' + pad(upd.getHours()) + ':' + pad(upd.getMinutes()) : ''}</span></div>
   <div class="list">${hoje.map(x => `<div class="li" style="border-color:rgba(255,255,255,.15);min-height:44px"><span style="width:22px;flex:none">${x.feito ? '✓' : '○'}</span><div class="grow"><div style="${x.feito ? 'opacity:.75' : ''}">${esc(x.c)}</div><div class="small" style="color:#BFDBFE">${esc(x.h)} · ${esc(x.t)}</div></div></div>`).join('') || '<p class="empty" style="color:#BFDBFE">Nada na agenda de hoje.</p>'}</div>
   <div class="grid2">${[['Semana', `${hm2(e.semana?.minFeitos || 0)} de ${hm2(e.semana?.minPrevistos || 0)}`], ['Blocos da semana', `${e.semana?.feitos || 0} de ${e.semana?.previstos || 0}`], ['Teoria do cronograma', `${e.progresso?.pct ?? 0}%`], ['Erros para revisar', `${e.erros?.revisarHoje ?? 0} hoje · ${e.erros?.revisarAmanha ?? 0} amanhã`]].map(([a, b]) => `<div style="background:rgba(255,255,255,.12);border-radius:8px;padding:10px"><div class="small" style="color:#BFDBFE">${a}</div><b style="font-size:16px;font-weight:500">${esc(b)}</b></div>`).join('')}</div>
   ${link}`;
}

// ---------- telas ----------
const V = {};
V.hoje = () => {
  const t = today(), d = dia(t), c = cfg(), h = new Date().getHours();
  const ola = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const s = sonoH(d.checkin), med = mediaSono();
  const ph = planoHoje(), li = livreInfo();
  const est = d.estudo || {}; const caixaItens = caixa().itens.filter(x => !x.del && !x.feito);
  const pr = d.prioridades; const feitas = pr.filter(p => p.texto && p.feito).length;
  const gastoHoje = gastosMes(monthOf(t)).filter(l => l.data === t).reduce((a, l) => a + l.valor, 0);
  const habFeitos = habs().filter(x => d.habitos?.[x.id]).length;
  return banner(ola, dateLong(t)) + `<main class="wrap">
  <section class="card"><div class="row"><h2>Check-in</h2><span class="small">do relógio</span></div>
   <div class="grid2"><label class="field">Dormiu às<input type="time" data-bind="checkin.dormiu" value="${esc(d.checkin.dormiu || '')}"></label>
   <label class="field">Acordou às<input type="time" data-bind="checkin.acordou" value="${esc(d.checkin.acordou || '')}"></label></div>
   ${s ? `<div><b style="font-size:20px">${hm(s)}</b> de sono${med ? ` <span class="small">· média da semana ${hm(med)}</span>` : ''}</div>` : ''}
   <span class="label">Energia agora</span><div class="grid5">${[1,2,3,4,5].map(n => `<button class="chip ${d.checkin.energia === n ? 'on' : ''}" data-act="energia" data-v="${n}">${n}</button>`).join('')}</div></section>

  <section class="card"><span class="label" style="color:var(--acc)">Manhã</span><h2>Que bem farei hoje?</h2>
   <textarea data-bind="frase" placeholder="Em uma frase">${esc(d.frase)}</textarea>
   <span class="label">3 prioridades</span>
   ${pr.map((p, i) => `<div class="row" style="gap:10px"><input type="checkbox" data-act="prio" data-i="${i}" ${p.feito ? 'checked' : ''} aria-label="Concluída"><input type="text" data-bind="prioridades.${i}.texto" value="${esc(p.texto)}" placeholder="Prioridade ${i + 1}" style="${p.feito ? 'text-decoration:line-through;color:var(--muted)' : ''}"></div>${p.ontem ? '<span class="small" style="margin:-6px 0 0 32px">veio de ontem</span>' : ''}`).join('')}</section>

  <div class="grid2">
   <a class="tile" href="#treino" style="background:var(--treino)"><span class="small" style="color:#fff">Treino de hoje</span><b style="font-size:21px;font-weight:500">${ph?.t ? esc(ph.t.nome) : ph?.antes ? 'Começa ' + dateShort(treino().plano.inicio) : 'Descanso'}</b><span style="font-size:13px;margin-top:auto">${ph?.t ? esc(ph.t.foco) : 'Recupere bem'}</span></a>
   <a class="tile" href="#dinheiro" style="background:var(--dinheiro)"><span class="small" style="color:#fff">Pode gastar hoje</span><b style="font-size:28px">${li ? brl(Math.max(0, Math.floor(li.porDia))) : '—'}</b><span style="font-size:13px;margin-top:auto">${li ? 'livre: ' + brl(Math.round(li.livre)) : 'Informe o saldo no Dinheiro'}</span></a>
  </div>

  <section class="card" style="background:#174EA6;color:#fff">${estudoCard(t)}</section>

  <section class="card"><div class="row"><h2>Hábitos</h2><span class="small">${habFeitos} de ${habs().length} hoje</span></div>
   ${habs().map(x => { const on = d.habitos?.[x.id]; return `<button class="chip ${on ? 'on' : ''}" data-act="habito" data-id="${x.id}" style="display:flex;justify-content:space-between;align-items:center;min-height:50px;border-radius:8px;text-align:left"><span>${on ? '✓ ' : ''}${esc(x.nome)}</span><span style="font-size:13px">${streak(x.id)} ${streak(x.id) === 1 ? 'dia' : 'dias'}</span></button>`; }).join('') || '<p class="empty">Nenhum hábito. Adicione em Ajustes.</p>'}</section>

  <section class="card"><h2>Caixa de entrada</h2>
   <form class="row" data-form="caixa"><input type="text" name="t" placeholder="Ideia, tarefa, lembrete…" aria-label="Novo item"><button class="btn small">Anotar</button></form>
   <div class="list">${caixaItens.map(x => `<div class="li"><span class="grow" style="${x.tag === 'descartar' ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(x.texto)}</span><button class="tag ${x.tag || ''}" data-act="tag" data-id="${x.id}">${{agora: 'Fazer agora', futuro: 'Projeto futuro', descartar: 'Descartar'}[x.tag] || 'Triar'}</button><button class="tag" data-act="caixa-ok" data-id="${x.id}" aria-label="Concluir">✓</button></div>`).join('') || '<p class="empty">Vazia.</p>'}</div></section>

  <section class="card dark"><div class="row"><span class="label">Noite</span><span class="small">a partir das 18h</span></div><h2>Que bem fiz hoje?</h2>
   <textarea data-bind="noite.texto" placeholder="O que valeu o dia" style="background:#111827;color:#fff;border-color:#374151">${esc(d.noite?.texto || '')}</textarea>
   ${d.noite?.fechado ? `<div class="grid2">${[['Prioridades', `${feitas} de ${pr.filter(p => p.texto).length}`], ['Hábitos', `${habFeitos} de ${habs().length}`], ['Estudo', (() => { const xs = estudo()?.agenda?.[t] || []; return xs.length ? `${xs.filter(x => x.feito).length} de ${xs.length} blocos` : '—'; })()], ['Gastou hoje', brl(gastoHoje)]].map(([a, b]) => `<div style="background:rgba(255,255,255,.1);border-radius:8px;padding:10px"><div class="small">${a}</div><b style="font-size:17px">${esc(b)}</b></div>`).join('')}</div>
   <p style="margin:0;color:#BBF7D0;font-weight:500">Dia fechado${pr.some(p => p.texto && !p.feito) ? ' · o que faltou vai para amanhã' : ''}</p>` : `<button class="btn light" data-act="fechar-dia">Fechar o dia</button>`}</section>
  ${helpBtn('hoje', 'do seu dia')}</main>`;
};

V.treino = () => {
  const p = treino().plano; if (!p) return banner('Treino', 'Sem plano') + `<main class="wrap"><section class="card"><p class="empty">Nenhum plano ainda. Conecte o repositório em Ajustes.</p></section></main>`;
  const ph = planoHoje(); const sel = state.treinoSel || ph.key || 'supA'; const t = p.treinos[sel];
  const segIso = addDays(today(), -((parseD(today()).getDay() + 6) % 7));
  const draft = state.draft[sel] || (state.draft[sel] = {ex: t.ex.map(e => { const u = ultimaCarga(e.n); return {n: e.n, carga: u?.carga ?? '', reps: '', feito: false}; }), sobra: null, cansaco: null});
  const exs = [...new Set(regs().flatMap(r => (r.ex || []).filter(e => e.carga != null).map(e => e.n)))];
  const evo = state.evo && exs.includes(state.evo) ? state.evo : exs[0];
  return banner('Treino', `${p.nome} · Semana ${Math.max(1, Math.min(ph.sem, p.semanas))} de ${p.semanas}${ph.fase ? ' · ' + ph.fase.nome : ''}`) + `<main class="wrap">
  ${ph.fase ? `<div class="alert" style="background:#E6F4EA;color:#0D652D">${esc(ph.fase.regra)}</div>` : ph.antes ? `<div class="alert">O bloco começa em ${dateShort(p.inicio)}.</div>` : `<div class="alert">Bloco terminado: peça o próximo ao Claude.</div>`}
  <div class="grid7">${[1,2,3,4,5,6,0].map((wd, i) => { const iso = addDays(segIso, i), k = p.semana[String(wd)]; const done = regs().some(r => r.data === iso && r.treino !== 'extra');
    return `<div class="day ${iso === today() ? 'on' : ''}">${DOW[wd]}<b>${k ? (done ? '✓' : k.replace('sup', 'S').replace('inf', 'I').replace('circ', 'C')) : '—'}</b></div>`; }).join('')}</div>
  <div style="display:flex;gap:6px;flex-wrap:wrap">${Object.entries(p.treinos).map(([k, v]) => `<button class="chip ${k === sel ? 'on' : ''}" data-act="treino-sel" data-k="${k}">${esc(v.nome)}</button>`).join('')}</div>
  <section class="card"><span class="label" style="color:var(--acc)">${sel === ph.key ? 'Hoje' : 'Outro dia'} · ${esc(t.foco)}</span><h2>${esc(t.nome)}</h2>
   ${t.ex.map((e, i) => { const dx = draft.ex[i]; return `<div class="ex"><div class="row"><label class="row" style="gap:10px;justify-content:flex-start"><input type="checkbox" data-act="ex-feito" data-i="${i}" ${dx.feito ? 'checked' : ''}><b style="${dx.feito ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(e.n)}</b></label><span class="small" style="white-space:nowrap">${e.s} × ${esc(e.r)}${e.d ? ` · ${e.d}s` : ''}</span></div>
    <div class="in"><label class="field">Carga (kg)<input type="number" inputmode="decimal" step="0.5" data-draft="carga" data-i="${i}" value="${esc(dx.carga)}"></label><label class="field">Reps na última<input type="number" inputmode="numeric" data-draft="reps" data-i="${i}" value="${esc(dx.reps)}"></label></div></div>`; }).join('')}
   <span class="small">Na última série, sobraram quantas repetições?</span>
   <div class="grid4">${['0','1','2','3+'].map(v => `<button class="chip ${draft.sobra === v ? 'on' : ''}" data-act="sobra" data-v="${v}">${v}</button>`).join('')}</div>
   <span class="small">Cansaço hoje</span>
   <div class="grid5">${[1,2,3,4,5].map(v => `<button class="chip ${draft.cansaco === v ? 'on' : ''}" data-act="cansaco" data-v="${v}">${v}</button>`).join('')}</div>
   <button class="btn" data-act="registrar">Registrar treino</button></section>
  <details class="card"><summary>+ Atividade extra (corrida, natação…)</summary><form data-form="extra" class="grid2"><label class="field">Atividade<input type="text" name="a" placeholder="Corrida"></label><label class="field">Minutos<input type="number" name="m" inputmode="numeric"></label><button class="btn small" style="grid-column:1/-1">Salvar atividade</button></form></details>
  <section class="card"><div class="row"><h2>Evolução</h2><span class="small">carga por sessão</span></div>
   ${exs.length ? `<select data-act="evo" aria-label="Exercício">${exs.map(n => `<option ${n === evo ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${chart(evo)}` : '<p class="empty">O gráfico aparece depois dos primeiros registros.</p>'}</section>
  <section class="card"><h2>Últimos treinos</h2><div class="list">${regs().slice(0, 6).map(r => `<div class="li"><div class="grow"><div>${esc(r.nome || r.treino)}</div><div class="small">${dateShort(r.data)}${r.sobra != null ? ' · sobraram ' + esc(r.sobra) : ''}${r.cansaco ? ' · cansaço ' + r.cansaco : ''}${r.min ? ' · ' + r.min + ' min' : ''}</div></div></div>`).join('') || '<p class="empty">Nenhum ainda.</p>'}</div>
   <a href="${esc(p.doc || '#')}" target="_blank" rel="noopener" class="small" style="color:var(--acc)">Ver o plano completo</a></section>
  ${helpBtn('treino', 'dos seus treinos')}</main>`;
};
function chart(nome) {
  const pts = regs().slice().reverse().map(r => ({d: r.data, c: (r.ex || []).find(e => e.n === nome && e.carga != null)?.carga})).filter(x => x.c != null);
  if (!pts.length) return '';
  const W = 320, H = 140, mn = Math.min(...pts.map(p => p.c)), mx = Math.max(...pts.map(p => p.c)), rg = mx - mn || 1;
  const X = i => 20 + (pts.length === 1 ? (W - 40) / 2 : i * (W - 40) / (pts.length - 1)), Y = v => mx === mn ? H / 2 : H - 22 - (v - mn) / rg * (H - 44);
  const ch = pts[pts.length - 1].c - pts[0].c;
  return `<div><b style="font-size:26px">${pts[pts.length - 1].c} kg</b> <span class="small">${ch >= 0 ? '+' : ''}${ch} kg desde ${dateShort(pts[0].d)}</span></div>
  <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução de ${esc(nome)}"><polyline points="${pts.map((p, i) => `${X(i)},${Y(p.c)}`).join(' ')}" fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.c)}" r="4" fill="var(--acc)"/>`).join('')}<text x="20" y="${H - 4}" font-size="11" fill="currentColor" opacity=".7">${dateShort(pts[0].d)}</text><text x="${W - 20}" y="${H - 4}" font-size="11" fill="currentColor" opacity=".7" text-anchor="end">${dateShort(pts[pts.length - 1].d)}</text></svg>`;
}

function bancoCard() {
  const b = banco(); if (!b) return '';
  return `<section class="card"><div class="row"><h2>Nos bancos</h2><span class="small">${quando(b.atualizado)}</span></div><div class="list">
   ${b.contas.map(c => `<div class="li"><div class="grow"><div>${esc(c.banco)}</div><div class="small">conta</div></div><span class="num">${brl(c.saldo)}</span></div>`).join('')}
   ${b.cartoes.map(c => `<div class="li"><div class="grow"><div>Cartão ${esc(c.banco)}${c.final ? ' ·' + esc(String(c.final).slice(-4)) : ''}</div><div class="small">limite usado${c.disponivel != null ? ` · disponível ${brl(c.disponivel)}${c.limite ? ' de ' + brl(c.limite) : ''}` : ''}</div></div><span class="num">−${brl(c.aPagar)}</span></div>`).join('')}
   ${b.totais.guardado ? `<div class="li"><div class="grow"><div>Guardado</div><div class="small">cofrinhos e investimentos</div></div><span class="num">${brl(b.totais.guardado)}</span></div>` : ''}
   ${b.totais.emprestimosDevendo ? `<a class="li" href="#dinheiro-dividas" style="color:inherit;text-decoration:none"><div class="grow"><div>Empréstimos</div><div class="small">saldo devedor no banco ›</div></div><span class="num">−${brl(b.totais.emprestimosDevendo)}</span></a>` : ''}
  </div></section>`;
}
function bancoEmprestimos() {
  const b = banco(); if (!b?.emprestimos?.length) return '';
  return `<section class="card"><div class="row"><h2>No banco</h2><span class="small">Open Finance · ${quando(b.atualizado)}</span></div><div class="list">
   ${b.emprestimos.filter(e => e.saldoDevedor !== 0).map(e => `<div class="li"><div class="grow"><div>${esc(e.produto || 'Empréstimo')} · ${esc(e.banco)}</div><div class="small">${e.parcelas ? `${e.pagas ?? 0} de ${e.parcelas} pagas` : ''}${e.contratado ? ` · contratado ${brl(e.contratado)}` : ''}${e.cetAno ? ` · CET ${Math.round(e.cetAno < 5 ? e.cetAno * 100 : e.cetAno)}% ao ano` : ''}${e.atrasadas ? ` · <b style="color:#B45309">${e.atrasadas} atrasada(s)</b>` : ''}</div></div><span class="num">${e.saldoDevedor != null ? brl(e.saldoDevedor) : '—'}</span></div>`).join('')}
  </div><span class="small">Valor à direita = quanto falta para quitar hoje, segundo o banco.</span></section>`;
}
V.dinheiro = sub => {
  sub = sub || 'mes'; const c = cfg(), m = monthOf(today()), f = finM(m);
  const seg = `<nav class="seg">${[['mes', 'Mês'], ['metas', 'Metas'], ['dividas', 'Dívidas']].map(([k, n]) => `<a href="#dinheiro${k === 'mes' ? '' : '-' + k}" class="${sub === k ? 'on' : ''}">${n}</a>`).join('')}</nav>`;
  const head = banner('Dinheiro', MES[parseD(today()).getMonth()].replace(/^./, x => x.toUpperCase()));
  if (sub === 'metas') return head + `<main class="wrap">${seg}${metasHtml(true)}${simulador()}${helpBtn('dinheiro', 'das suas finanças')}</main>`;
  if (sub === 'dividas') { const dv = dividas();
    return head + `<main class="wrap">${seg}<section class="card acc"><span class="label">Falta pagar${dv.conhecido ? '' : ' (estimativa)'}</span><span class="big">${brl(Math.round(dv.restante))}</span><span class="small">Empréstimos e parcelas do cartão</span></section>
    <section class="card"><div class="row"><h2>Empréstimos</h2><span class="small">mais caro primeiro</span></div>
    ${c.emprestimos.slice().sort((a, b) => (b.jurosMes || 0) - (a.jurosMes || 0)).map(e => `<div style="border:1.5px ${e.parcela ? 'solid' : 'dashed'} ${e.jurosMes ? 'var(--acc)' : 'var(--line)'};border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px">
     <div class="row"><b style="font-weight:500">${esc(e.nome)}</b>${e.jurosMes ? `<span class="small" style="color:#B45309;font-weight:500">${e.jurosMes}% ao mês</span>` : ''}</div>
     <div class="grid2"><label class="field">Parcela (R$)<input type="number" inputmode="decimal" step="0.01" data-emp="${e.id}" data-k="parcela" value="${e.parcela ?? ''}"></label><label class="field">Nº de parcelas<input type="number" inputmode="numeric" data-emp="${e.id}" data-k="total" value="${e.total ?? ''}"></label></div>
     <div class="row"><span class="small">${e.parcela && e.total ? `Pagas ${e.pagas || 0} de ${e.total} · total ${brl(e.parcela * e.total)} por ${brl(e.recebido)}` : 'Recebeu ' + brl(e.recebido) + ' · ' + esc(e.obs || 'parcelas a confirmar')}</span>${e.parcela && e.total && (e.pagas || 0) < e.total ? `<button class="btn small ghost" data-act="paga" data-id="${e.id}">+1 paga</button>` : ''}</div></div>`).join('')}
    <p class="small" style="margin:0">Sobrou dinheiro? Adiantar o empréstimo mais caro dá desconto proporcional nos juros.</p></section>
    ${bancoEmprestimos()}
    <section class="card"><h2>Parcelas do cartão</h2><div class="list">${c.parcelas.filter(p => p.restantes > 0).map(p => `<div class="li"><div class="grow"><div>${esc(p.nome)}</div><div class="small">faltam ${p.restantes} · até ${esc(p.ultima)}</div></div><span class="num">${brl(p.valor)}</span><button class="tag" data-act="parcela-paga" data-id="${p.id}">−1</button></div>`).join('') || '<p class="empty">Nenhuma.</p>'}</div></section>
    ${helpBtn('dinheiro', 'das suas finanças')}</main>`; }
  // mês
  const li = livreInfo(); const gastos = gastosMes(m);
  const alertas = [];
  c.limites.forEach(l => { const s = somaCat(m, l.cat); if (s >= l.teto) alertas.push(`<b>${esc(l.cat)}</b> passou do limite: ${brl(s)} de ${brl(l.teto)}.`); else if (s >= .8 * l.teto) alertas.push(`<b>${esc(l.cat)}</b> chegou a ${Math.round(s / l.teto * 100)}% do limite.`); });
  const dep = gastos.filter(l => l.cat === 'Apostas').length; if (dep > 1) alertas.push(`<b>Apostas:</b> ${dep} depósitos este mês. A regra é um só.`);
  gastos.filter(l => l.valor >= (c.corteGasto || 150) && !['Fatura do cartão', 'Pessoas'].includes(l.cat)).slice(-2).forEach(l => alertas.push(`Gasto acima de ${brl(c.corteGasto)}: ${esc(l.desc)} (${brl(l.valor)}).`));
  const filt = state.filtro || 'Todos'; const lista = f.lancamentos.filter(l => !l.del && (filt === 'Todos' || l.forma === filt)).sort((a, b) => (b.data + (b.hora || '')).localeCompare(a.data + (a.hora || '')));
  const mesesFut = [1, 2, 3, 4].map(k => { const d = new Date(parseD(today()).getFullYear(), parseD(today()).getMonth() + k, 1); const mm = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; return {n: MES[d.getMonth()].slice(0, 3), v: c.parcelas.filter(p => p.restantes > 0 && p.ultima >= mm && monthsBetween(m, mm) <= p.restantes).reduce((a, p) => a + p.valor, 0)}; });
  const assAtivas = c.assinaturas.filter(s => !s.del); const assTot = assAtivas.reduce((a, s) => a + s.valor, 0);
  const entr = f.lancamentos.filter(l => l.tipo === 'entrada' && l.cat === 'Renda').reduce((a, l) => a + l.valor, 0); const sai = gastos.reduce((a, l) => a + l.valor, 0);
  return head + `<main class="wrap">${seg}
  <section class="card acc"><span class="label">Livre até o próximo salário</span><span class="big">${li ? brl(Math.round(li.livre)) : '—'}</span><span class="small">${li ? `${brl(Math.floor(Math.max(0, li.porDia)))} por dia até ${dateShort(li.ps)}${li.faturaDepois ? ` · a fatura vence ${dateShort(li.faturaDepois)}, depois do salário` : ''}` : 'Informe o saldo da conta'}</span>
   <div class="grid2"><label class="field" style="color:#fff">Na conta (R$)<input type="number" inputmode="decimal" step="0.01" data-fin="saldoConta" value="${f.saldoConta ?? ''}"></label><label class="field" style="color:#fff">Limite usado no cartão (R$)<input type="number" inputmode="decimal" step="0.01" data-fin="faturaAberta" value="${f.faturaAberta ?? ''}"></label></div>${f.bancoEm ? `<span class="small">Atualizado pelo banco em ${quando(f.bancoEm)}</span>` : ''}</section>
  ${bancoCard()}
  ${alertas.map(a => `<div class="alert">${a}</div>`).join('')}
  <section class="card"><h2>Limites do mês</h2>${c.limites.map(l => { const s = somaCat(m, l.cat), pc = Math.min(100, s / l.teto * 100); return `<div style="display:flex;flex-direction:column;gap:5px"><div class="row"><span>${esc(l.cat)}</span><span class="num"><b>${brl(s)}</b> / ${brl(l.teto)}</span></div><div class="bar"><i style="width:${pc}%;${pc >= 80 ? 'background:#B45309' : ''}"></i></div>${l.nota ? `<span class="small">${esc(l.nota)}</span>` : ''}</div>`; }).join('') || '<p class="empty">Sem limites definidos.</p>'}</section>
  <section class="card"><h2>Novo lançamento</h2><form data-form="lanc" style="display:flex;flex-direction:column;gap:10px">
   <div class="grid2"><label class="field">Valor (R$)<input type="number" inputmode="decimal" step="0.01" name="valor" required></label><label class="field">Data<input type="date" name="data" value="${today()}"></label></div>
   <label class="field">Descrição<input type="text" name="desc" placeholder="Almoço" required></label>
   <div class="grid2"><label class="field">Categoria<select name="cat">${c.categorias.map(x => `<option>${esc(x)}</option>`).join('')}</select></label><label class="field">Forma<select name="forma"><option>Pix</option><option>Débito</option><option>Crédito</option></select></label></div>
   <div class="grid2"><button class="btn" name="tipo" value="saida">Saída</button><button class="btn ghost" name="tipo" value="entrada">Entrada</button></div></form>
   <label class="btn ghost" style="display:grid;place-items:center;cursor:pointer">Importar extrato do PicPay (CSV)<input type="file" accept=".csv,text/csv" data-act="csv" hidden></label></section>
  <section class="card"><h2>Lançamentos</h2><div style="display:flex;gap:6px;flex-wrap:wrap">${['Todos', 'Pix', 'Débito', 'Crédito'].map(x => `<button class="chip ${filt === x ? 'on' : ''}" data-act="filtro" data-v="${x}">${x}</button>`).join('')}</div>
   <div class="list">${lista.slice(0, state.mais ? 200 : 15).map(l => `<div class="li"><div class="grow"><div>${esc(l.desc)}</div><div class="small">${esc(l.forma)} · ${esc(l.cat)} · ${dateShort(l.data)}${l.origem === 'banco' ? ` · ${esc(l.banco || 'banco')}` : ''}${l.pendente ? ' · pendente' : ''}</div></div><span class="num" style="${l.tipo === 'entrada' ? 'color:#188038' : ''}">${l.tipo === 'entrada' ? '+' : ''}${brl(l.valor)}</span><button class="tag" data-act="lanc-del" data-id="${l.id}" aria-label="Apagar">✕</button></div>`).join('') || '<p class="empty">Nada neste mês.</p>'}</div>
   ${lista.length > 15 && !state.mais ? '<button class="btn small ghost" data-act="mais">Ver todos</button>' : ''}</section>
  <section class="card"><div class="row"><h2>Cartão</h2><span class="small">fecha dia ${c.cartao.fecha} · vence dia ${c.cartao.vence}</span></div>
   ${(() => { const fp = faturaProx(); return `<div class="li"><div class="grow"><div>Próxima fatura · vence ${dateShort(fp.vence)}</div><div class="small">estimada: parcelas ${brl(Math.round(fp.parcelas))} · assinaturas ${brl(Math.round(fp.assin))} · compras até ${dateShort(fp.fecha)} ${brl(Math.round(fp.compras))}</div></div><span class="num">${brl(Math.round(fp.total))}</span></div>`; })()}
   ${limiteUsado() != null ? `<div class="li"><div class="grow"><div>Limite usado</div><div class="small">inclui as parcelas futuras${c.cartao.limite ? ` · limite ${brl(c.cartao.limite)}` : ''}</div></div><span class="num">${brl(limiteUsado())}</span></div>` : ''}
   <span class="label">Parcelas já comprometidas</span><div class="grid4">${mesesFut.map(x => `<div class="day" style="color:var(--ink)">${x.n}<b>${brl(Math.round(x.v))}</b></div>`).join('')}</div>
   <div class="list">${c.parcelas.filter(p => p.restantes > 0).map(p => `<div class="li"><div class="grow"><div>${esc(p.nome)}</div><div class="small">faltam ${p.restantes} · até ${esc(p.ultima)}</div></div><span class="num">${brl(p.valor)}</span></div>`).join('')}</div></section>
  <section class="card"><div class="row"><h2>Assinaturas e contas fixas</h2><span class="num">${brl(assTot)}/mês</span></div><span class="small">${brl(Math.round(assTot * 12))} por ano${c.renda.valor ? ` · ${Math.round(assTot / c.renda.valor * 100)}% da renda` : ''}</span>
   <div class="list">${assAtivas.map(s => `<div class="li"><div class="grow"><div>${esc(s.nome)}</div><div class="small">dia ${s.dia}${s.forma === 'Pix' ? ' · fora do cartão' : ''} · ${brl(Math.round(s.valor * 12))}/ano</div></div><span class="num">${brl(s.valor)}</span></div>`).join('')}</div></section>
  <details class="card"><summary>Fechamento do mês</summary><div class="list">
   <div class="li"><span class="grow">Renda recebida</span><span class="num">${brl(entr)}</span></div>
   <div class="li"><span class="grow">Saídas registradas (sem cartão)</span><span class="num">${brl(Math.round(sai))}</span></div>
   ${c.limites.map(l => `<div class="li"><span class="grow">${esc(l.cat)}</span><span class="num">${brl(somaCat(m, l.cat))}</span></div>`).join('')}
   <div class="li"><span class="grow">Apostas: saiu / voltou</span><span class="num">${brl(somaCat(m, 'Apostas'))} / ${brl(f.lancamentos.filter(l => l.cat === 'Apostas' && l.tipo === 'entrada').reduce((a, l) => a + l.valor, 0))}</span></div></div>
   <p class="small" style="margin:0">Para o fechamento completo, use "Pedir ajuda ao Claude" e escreva "fecha o mês".</p></details>
  ${helpBtn('dinheiro', 'das suas finanças')}</main>`;
};
const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
function metaPct(mt) {
  if (mt.tipo === 'dividas') { const dv = dividas(); const tot = dv.restante + dv.pago; const p = tot ? dv.pago / tot * 100 : 0; return {p, txt: `${brl(Math.round(dv.restante))} faltam${dv.conhecido ? '' : ' (estimativa)'}`}; }
  if (mt.tipo === 'estudo') { const p = estudo()?.progresso; return {p: p?.pct || 0, txt: p ? `${p.teoriaFeitos} de ${p.teoriaTotal} blocos de teoria` : 'aguardando o Base PRF'}; }
  if (mt.tipo === 'treino') { const n = treinosSemana(); return {p: n / 5 * 100, txt: `${n} de 5 treinos nesta semana`}; }
  const p = mt.alvo ? (mt.atual || 0) / mt.alvo * 100 : 0; return {p, txt: mt.unidade === 'R$' ? `${brl(mt.atual || 0)} de ${brl(mt.alvo)}` : `${mt.atual || 0}${mt.unidade || ''} de ${mt.alvo}${mt.unidade || ''}`};
}
function metasHtml(onlyMoney) {
  const c = cfg(); const list = c.metas.filter(m => !m.del && (!onlyMoney || m.tipo === 'dividas' || m.unidade === 'R$'));
  return `<section class="card ${onlyMoney ? '' : 'acc'}"><span class="label">Metas de 2027</span>${list.map(mt => { const x = metaPct(mt); return `<div style="display:flex;flex-direction:column;gap:5px"><div class="row"><span>${esc(mt.nome)}</span><span class="small" style="text-align:right">${esc(x.txt)}</span></div>${mt.info ? `<span class="small">${esc(mt.info)}</span>` : ''}<div class="bar"><i style="width:${Math.max(2, Math.min(100, x.p))}%"></i></div>${mt.tipo === 'manual' ? `<label class="field" style="${onlyMoney ? '' : 'color:#fff'}">Atualizar (${esc(mt.unidade || '')})<input type="number" inputmode="decimal" data-meta="${mt.id}" value="${mt.atual ?? ''}"></label>` : ''}</div>`; }).join('') || '<p class="empty">Sem metas.</p>'}</section>`;
}
function simulador() {
  const r = cfg().metas.find(m => m.unidade === 'R$'); if (!r) return '';
  const v = state.sim || 190; const falta = Math.max(0, r.alvo - (r.atual || 0)); const meses = Math.ceil(falta / v);
  const d = new Date(2027, 4 + meses - 1, 1); // começa em maio/2027
  return `<section class="card"><h2>E se… (${esc(r.nome)})</h2><span class="small">Guardando por mês, a partir de maio</span><div class="grid4">${[100, 150, 190, 300].map(x => `<button class="chip ${x === v ? 'on' : ''}" data-act="sim" data-v="${x}">${brl(x)}</button>`).join('')}</div>
   <span class="small">Você chega lá em</span><b style="font-size:24px;font-weight:500">${MES[d.getMonth()].replace(/^./, x => x.toUpperCase())} de ${d.getFullYear()}</b><span class="small">Sem contar rendimento: com ele, um pouco antes.</span></section>`;
}
V.rumo = () => { const c = cfg();
  return banner('Rumo', 'O que importa em 2027') + `<main class="wrap">${metasHtml(false)}
  <details class="card"><summary>+ Nova meta</summary><form data-form="meta" style="display:flex;flex-direction:column;gap:10px"><label class="field">Meta<input type="text" name="nome" required></label><label class="field">Como acompanhar<input type="text" name="info" placeholder="Ex.: 4 treinos por semana"></label><div class="grid2"><label class="field">Alvo (opcional)<input type="number" name="alvo" inputmode="decimal"></label><label class="field">Unidade<select name="un"><option value="">número</option><option>R$</option><option>%</option></select></label></div><button class="btn">Adicionar meta</button></form></details>
  <section class="card"><h2>Anti-metas</h2><span class="small">O que você decidiu evitar</span><div class="list">${c.antimetas.filter(a => !a.del).map(a => `<div class="li"><span style="color:var(--acc)">⊘</span><span class="grow">${esc(a.texto)}</span><button class="tag" data-act="del" data-col="antimetas" data-id="${a.id}" aria-label="Remover">✕</button></div>`).join('')}</div>
   <form class="row" data-form="antimeta"><input type="text" name="t" placeholder="Nova anti-meta" aria-label="Nova anti-meta"><button class="btn small">Adicionar</button></form></section>
  <section class="card"><h2>Decisões</h2><div class="list">${c.decisoes.filter(d => !d.del).slice().reverse().map(d => `<div class="li" style="align-items:flex-start;flex-direction:column;gap:2px"><div class="row" style="width:100%"><b style="font-weight:500">${esc(d.titulo)}</b><span class="small">${dateShort(d.data)}</span></div><span class="small">${esc(d.porque)}</span></div>`).join('')}</div>
   <details><summary>+ Registrar decisão</summary><form data-form="decisao" style="display:flex;flex-direction:column;gap:10px"><label class="field">Decisão<input type="text" name="titulo" required></label><label class="field">Por quê (e as opções que tinha)<textarea name="porque"></textarea></label><button class="btn">Registrar</button></form></details></section>
  <section class="card"><h2>Não sugerir mais</h2><span class="small">O Claude evita isso ao montar treinos e planos</span><div style="display:flex;gap:6px;flex-wrap:wrap">${c.naoSugerir.filter(x => !x.del).map(x => `<button class="tag" data-act="del" data-col="naoSugerir" data-id="${x.id}">${esc(x.texto)} ✕</button>`).join('') || '<p class="empty">Nada ainda.</p>'}</div>
   <form class="row" data-form="nao"><input type="text" name="t" placeholder="Ex.: treinar de manhã" aria-label="Não sugerir"><button class="btn small">Adicionar</button></form></section>
  ${helpBtn('rumo', 'das suas metas')}</main>`; };
V.ajustes = () => { const k = conn() || {}; const c = cfg();
  return banner('Ajustes', 'Conexão e preferências') + `<main class="wrap">
  <section class="card"><h2>Repositório de dados</h2><span class="small">O app lê e grava seus dados no repositório privado do GitHub. A chave fica só neste aparelho.</span>
   <form data-form="conn" style="display:flex;flex-direction:column;gap:10px"><div class="grid2"><label class="field">Usuário<input type="text" name="owner" value="${esc(k.owner || 'zMath00')}" autocapitalize="off"></label><label class="field">Repositório<input type="text" name="repo" value="${esc(k.repo || 'vida-dados')}" autocapitalize="off"></label></div>
   <label class="field">Chave de acesso (token)<input type="password" name="token" value="${esc(k.token || '')}" autocomplete="off" placeholder="github_pat_…"></label>
   <button class="btn">Salvar e sincronizar</button></form>
   <details><summary>Como criar a chave</summary><ol class="small" style="margin:0;padding-left:18px;line-height:1.6"><li>No GitHub: Settings › Developer settings › Personal access tokens › Fine-grained tokens › Generate new token.</li><li>Repository access: <b>Only select repositories</b> › vida-dados.</li><li>Permissions › Repository permissions › <b>Contents: Read and write</b>.</li><li>Expiration: até 1 ano. Gere, copie e cole aqui.</li></ol></details>
   ${k.token ? '<button class="btn small ghost" data-act="sair">Desconectar deste aparelho</button>' : ''}</section>
  <section class="card"><h2>Renda e salário</h2><div class="grid2"><label class="field">Renda do mês (R$)<input type="number" inputmode="decimal" data-cfg="renda.valor" value="${c.renda.valor || ''}"></label><label class="field">Dia do salário<input type="number" inputmode="numeric" data-cfg="renda.diaSalario" value="${c.renda.diaSalario || ''}"></label></div></section>
  <section class="card"><h2>Hábitos</h2><div class="list">${c.habitos.filter(h => !h.del).map(h => `<div class="li"><span class="grow">${esc(h.nome)}</span><button class="tag" data-act="del" data-col="habitos" data-id="${h.id}">✕</button></div>`).join('')}</div><form class="row" data-form="habito"><input type="text" name="t" placeholder="Novo hábito" aria-label="Novo hábito"><button class="btn small">Adicionar</button></form></section>
  <section class="card"><h2>Seus dados</h2><button class="btn ghost" data-act="exportar">Baixar uma cópia (JSON)</button><span class="small">Versão 1 · dados em github.com/${esc(k.owner || '…')}/${esc(k.repo || '…')}</span></section></main>`; };

// ---------- estado da interface e roteamento ----------
const state = {draft: {}, treinoSel: null, filtro: 'Todos', sim: 190, evo: null, mais: false};
const TABCOLOR = {hoje: 'var(--hoje)', treino: 'var(--treino)', dinheiro: 'var(--dinheiro)', rumo: 'var(--rumo)', ajustes: '#5F6368'};
function route() {
  const h = (location.hash || '#hoje').slice(1); const [tab, sub] = h.split('-');
  const t = V[tab] ? tab : 'hoje';
  document.documentElement.style.setProperty('--acc', TABCOLOR[t]);
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue(`--${t}`).trim() || '#5F6368';
  document.querySelectorAll('nav.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === t));
  const y = scrollY, same = route.last === h; route.last = h;
  $('#app').innerHTML = V[t](sub);
  if (same) scrollTo(0, y);
}
const render = () => route();
window.addEventListener('hashchange', () => { state.mais = false; route(); scrollTo(0, 0); });

// ---------- eventos ----------
function setPath(obj, path, v) { const ks = path.split('.'); let o = obj; ks.slice(0, -1).forEach(k => { o = o[k] = o[k] ?? {}; }); o[ks.at(-1)] = v; }
document.addEventListener('change', async e => {
  const el = e.target, t = today();
  if (el.dataset.bind) { setPath(dia(t), el.dataset.bind, el.value); saveDia(t); if (/checkin/.test(el.dataset.bind)) render(); return; }
  if (el.dataset.draft) { const sel = state.treinoSel || planoHoje()?.key || 'supA'; state.draft[sel].ex[+el.dataset.i][el.dataset.draft] = el.value === '' ? '' : Number(el.value); return; }
  if (el.dataset.fin) { const f = finM(monthOf(t)); f[el.dataset.fin] = num(el.value); f.u = Date.now(); save(P.fin(monthOf(t)), 'financas: atualiza saldo'); render(); return; }
  if (el.dataset.cfg) { setPath(cfg(), el.dataset.cfg, num(el.value)); save(P.cfg, 'ajustes: renda'); return; }
  if (el.dataset.meta) { const mt = cfg().metas.find(x => x.id === el.dataset.meta); mt.atual = num(el.value); mt.u = Date.now(); save(P.cfg, `rumo: progresso ${mt.nome}`); render(); return; }
  if (el.dataset.emp) { const em = cfg().emprestimos.find(x => x.id === el.dataset.emp); em[el.dataset.k] = num(el.value); em.u = Date.now(); save(P.cfg, `dividas: ${em.nome}`); render(); return; }
  if (el.dataset.act === 'evo') { state.evo = el.value; render(); return; }
  if (el.dataset.act === 'csv' && el.files[0]) { try { const n = await importCSV(await el.files[0].text()); toast(`${n} lançamentos importados`); render(); } catch (err) { toast(err.message); } el.value = ''; }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT' || (b.tagName === 'INPUT' && b.type !== 'checkbox')) return;
  const a = b.dataset.act, t = today(), d = () => dia(t), c = cfg();
  const sel = () => state.treinoSel || planoHoje()?.key || 'supA';
  const act = {
    go: () => { location.hash = b.dataset.to; },
    ajuda: () => pedirAjuda(b.dataset.tab),
    energia: () => { d().checkin.energia = +b.dataset.v; saveDia(t, 'hoje: check-in'); render(); },
    prio: () => { const p = d().prioridades[+b.dataset.i]; p.feito = b.checked; saveDia(t, 'hoje: prioridades'); render(); },
    onibus: () => { d().estudo.onibus = b.checked; saveDia(t, 'hoje: estudo'); },
    habito: () => { const h = d().habitos; h[b.dataset.id] = !h[b.dataset.id]; saveDia(t, 'hoje: hábitos'); render(); },
    tag: () => { const it = caixa().itens.find(x => x.id === b.dataset.id); const o = ['agora', 'futuro', 'descartar', undefined]; it.tag = o[(o.indexOf(it.tag) + 1) % o.length]; it.u = Date.now(); save(P.caixa, 'caixa: triagem'); render(); },
    'caixa-ok': () => { const it = caixa().itens.find(x => x.id === b.dataset.id); it.feito = true; it.u = Date.now(); save(P.caixa, 'caixa: concluído'); render(); },
    'fechar-dia': () => { d().noite.fechado = true; saveDia(t, 'hoje: fechamento do dia'); render(); },
    'treino-sel': () => { state.treinoSel = b.dataset.k; render(); },
    'ex-feito': () => { state.draft[sel()].ex[+b.dataset.i].feito = b.checked; render(); },
    sobra: () => { state.draft[sel()].sobra = b.dataset.v; render(); },
    cansaco: () => { state.draft[sel()].cansaco = +b.dataset.v; render(); },
    registrar: () => { const k = sel(), dr = state.draft[k], tr = treino().plano.treinos[k];
      const ex = dr.ex.map(x => ({n: x.n, carga: x.carga === '' ? null : x.carga, reps: x.reps === '' ? null : x.reps, feito: x.feito}));
      if (!ex.some(x => x.feito || x.carga != null)) { toast('Marque ou preencha pelo menos um exercício.'); return; }
      treino().registros.push({id: uid('r'), data: t, treino: k, nome: tr.nome, ex, sobra: dr.sobra, cansaco: dr.cansaco, u: Date.now()});
      save(P.treino, `treino: ${tr.nome}`); const h = habs().find(x => /trein/i.test(x.nome)); if (h) { d().habitos[h.id] = true; saveDia(t, 'hoje: hábitos'); }
      delete state.draft[k]; toast('Treino registrado'); render(); },
    filtro: () => { state.filtro = b.dataset.v; render(); },
    mais: () => { state.mais = true; render(); },
    'lanc-del': () => { if (!confirm('Apagar este lançamento?')) return; const f = finM(monthOf(t)); const l = f.lancamentos.find(x => x.id === b.dataset.id); l.del = true; l.u = Date.now(); save(P.fin(monthOf(t)), `financas: apaga ${l.desc}`); render(); },
    paga: () => { const em = c.emprestimos.find(x => x.id === b.dataset.id); em.pagas = (em.pagas || 0) + 1; em.u = Date.now(); save(P.cfg, `dividas: parcela paga ${em.nome}`); render(); },
    'parcela-paga': () => { const p = c.parcelas.find(x => x.id === b.dataset.id); p.restantes = Math.max(0, p.restantes - 1); p.u = Date.now(); save(P.cfg, `cartao: parcela ${p.nome}`); render(); },
    sim: () => { state.sim = +b.dataset.v; render(); },
    del: () => { const it = c[b.dataset.col].find(x => x.id === b.dataset.id); it.del = true; it.u = Date.now(); save(P.cfg, `remove: ${it.texto || it.nome || ''}`); render(); },
    sair: () => { if (confirm('Desconectar? Os dados continuam no GitHub.')) { localStorage.clear(); location.reload(); } },
    exportar: () => { const all = {}; Object.keys(files).forEach(k => all[k] = files[k].data); const u = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], {type: 'application/json'})); const x = document.createElement('a'); x.href = u; x.download = `vida-${t}.json`; x.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); },
  };
  if (act[a]) act[a]();
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const fm = e.target, F = new FormData(fm), k = fm.dataset.form, c = cfg(), t = today();
  const txt = (F.get('t') || '').trim();
  if (k === 'caixa' && txt) { caixa().itens.push({id: uid('c'), texto: txt, criado: t, u: Date.now()}); save(P.caixa, `caixa: ${txt.slice(0, 40)}`); }
  if (k === 'antimeta' && txt) { c.antimetas.push({id: uid('am'), texto: txt, u: Date.now()}); save(P.cfg, `rumo: anti-meta ${txt}`); }
  if (k === 'nao' && txt) { c.naoSugerir.push({id: uid('ns'), texto: txt, u: Date.now()}); save(P.cfg, `rumo: não sugerir ${txt}`); }
  if (k === 'habito' && txt) { c.habitos.push({id: uid('h'), nome: txt, u: Date.now()}); save(P.cfg, `ajustes: hábito ${txt}`); }
  if (k === 'meta') { const alvo = num(F.get('alvo')); c.metas.push({id: uid('m'), nome: F.get('nome'), info: F.get('info'), tipo: 'manual', alvo, atual: 0, unidade: F.get('un'), u: Date.now()}); save(P.cfg, `rumo: meta ${F.get('nome')}`); }
  if (k === 'decisao') { c.decisoes.push({id: uid('d'), titulo: F.get('titulo'), porque: F.get('porque'), data: t, u: Date.now()}); save(P.cfg, `rumo: decisão ${F.get('titulo')}`); }
  if (k === 'extra') { const a = (F.get('a') || '').trim(); if (!a) return; treino().registros.push({id: uid('r'), data: t, treino: 'extra', nome: a, min: num(F.get('m')), ex: [], u: Date.now()}); save(P.treino, `treino: extra ${a}`); toast('Atividade salva'); }
  if (k === 'lanc') { const v = num(F.get('valor')); if (!v) return; const tipo = e.submitter?.value || 'saida', data = F.get('data') || t;
    finM(monthOf(data)).lancamentos.push({id: uid('l'), data, hora: new Date().toTimeString().slice(0, 5), desc: F.get('desc'), valor: v, tipo, cat: F.get('cat'), forma: F.get('forma'), origem: 'manual', u: Date.now()});
    save(P.fin(monthOf(data)), `financas: ${F.get('desc')} ${brl(v)}`); toast('Lançado'); }
  if (k === 'conn') { const owner = F.get('owner').trim(), repo = F.get('repo').trim(), token = F.get('token').trim();
    ls.set('vida:conn', {owner, repo, token, branch: 'main'}); setSync('pendente', 'Conectando…');
    try { const r = await gh('data/config.json'); if (!r.ok) throw new Error(r.status === 404 ? 'Não achei data/config.json nesse repositório.' : r.status === 401 ? 'Chave inválida.' : 'Erro ' + r.status);
      await loadAll(true); toast('Conectado'); location.hash = 'hoje'; } catch (err) { setSync('erro', err.message); toast(err.message); } return; }
  render();
});

// ---------- início ----------
async function loadAll(force) {
  const m = monthOf(today()), mPrev = monthOf(addDays(today().slice(0, 8) + '01', -1));
  await Promise.all([fetchFile(P.cfg, DEF_CFG), fetchFile(P.treino, DEF_TREINO), fetchFile(P.caixa, {itens: []}), fetchFile(P.estudo, null), fetchFile(P.banco, null), fetchFile(P.dias(m), {dias: {}}), fetchFile(P.dias(mPrev), {dias: {}}), fetchFile(P.fin(m), {saldoConta: null, faturaAberta: null, lancamentos: []})]);
  setSync(conn() ? 'ok' : 'local', conn() ? 'Sincronizado' : 'Só neste aparelho: conecte em Ajustes');
  render(); pushAll();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && conn()) loadAll(); });
if (!conn() && !location.hash) location.hash = 'ajustes';
render(); loadAll();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
