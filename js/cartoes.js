// Aba Cartões: cada cartão com o limite, a fatura escolhida, as compras dela e o botão Pagar.
// Também tem o formulário de cadastro do cartão (usado aqui e em Ajustes).
{
const K = window.Cartoes = {};
const escolhida = {};   // fatura que está aberta na tela, por cartão
// Cartões abertos (os outros ficam recolhidos): lembrado neste navegador
const abertos = () => new Set((U.pref('cartoes-abertos') || '').split(',').filter(Boolean));
const ROT_SIT = {aberta: 'aberta', fechada: 'fechada', paga: '✓ paga', vencida: '⚠ vencida', vazia: 'sem compras', credito: '💚 crédito'};

Telas.cartoes = {
  desenhar(main) {
    const cartoes = Calc.cartoes();
    const ac = K.acertos(), soltos = ac.pagamentos.length + ac.previstas.criar.length + ac.previstas.apagar.length;
    let html = `<h2 class="tit">Cartões de crédito <span class="acoes">
      ${soltos ? `<button class="bt" id="k-ligar" title="Pagamentos na fatura certa e parcelas que ainda vão vir">🔧 Acertar faturas (${soltos})</button>` : ''}
      ${App.botoesModo()}
      <button class="bt" id="k-novo">＋ Novo cartão</button></span></h2>`;
    if (!cartoes.length) html += `<div class="caixa vazio">Nenhum cartão cadastrado.<br>Cadastre o cartão com o <b>dia do fechamento</b> e o <b>dia do vencimento</b>:<br>assim cada compra cai sozinha na fatura certa.</div>`;
    html += '<div class="cartoes-lista">';
    const abre = abertos();
    for (const k of cartoes) {
      const cor0 = Calc.corDe(k);
      const fundo = cor0 ? ` style="background:linear-gradient(120deg,${cor0},color-mix(in srgb,${cor0} 55%,#000))"` : '';
      if (!abre.has(k.id)) {
        // Recolhido: só a fatura atual e a situação (toque para abrir)
        const atual0 = Calc.faturaAtual(k), f0 = Calc.fatura(k, atual0);
        const vencidas = Calc.faturasDoCartao(k).filter(f => f < atual0 && Calc.fatura(k, f).situacao === 'vencida').length;
        html += `<article class="cc recolhido"><button type="button" class="cc-topo cc-botao" data-abrir="${k.id}" aria-expanded="false"${fundo}>
          <div><h3>💳 ${esc(k.nome)} <span class="seta-abrir" aria-hidden="true">▸</span></h3>
            <small>fatura ${U.nomeMes(atual0, 'ano')} · <b style="color:#fff">${U.dinheiro(f0.total)}</b> · ${ROT_SIT[f0.situacao]} · vence ${U.dataCurta(f0.vence)}${vencidas ? ` · <b style="color:#ffd9d4">⚠ ${vencidas} vencida${vencidas > 1 ? 's' : ''}</b>` : ''}</small></div>
          <small>Toque para abrir</small></button></article>`;
        continue;
      }
      const faturas = Calc.faturasDoCartao(k), atual = Calc.faturaAtual(k);
      const fat = /^\d{4}-\d{2}$/.test(escolhida[k.id] || '') ? escolhida[k.id] : atual;   // qualquer mês, mesmo sem compras
      const fa = Calc.fatura(k, fat);
      const usado = Calc.limiteUsado(k), limite = +k.limite || 0;
      const rotSit = ROT_SIT[fa.situacao];
      // Próximas faturas (a partir da atual): mostra quanto já está comprometido
      const proximas = faturas.filter(f => f >= U.somarMes(atual, -1)).slice(0, 8);
      const cor = Calc.corDe(k);
      html += `<article class="cc">
        <div class="cc-topo cc-botao" role="button" tabindex="0" data-fechar="${k.id}" aria-expanded="true" title="Recolher"${cor ? ` style="background:linear-gradient(120deg,${cor},color-mix(in srgb,${cor} 55%,#000))"` : ''}>
          <div><h3>💳 ${esc(k.nome)} <span class="seta-abrir" aria-hidden="true">▾</span></h3><small>fecha dia ${k.fechamento} · vence dia ${k.vencimento}</small></div>
          ${limite ? `<div><small>Limite usado ${U.dinheiro(usado)} de ${U.dinheiro(limite)}</small>
            <div class="prog" title="Disponível: ${U.dinheiro(limite - usado)}"><i style="width:${Math.min(100, usado / limite * 100).toFixed(1)}%"></i></div>
            <small>Disponível: <b style="color:#fff">${U.dinheiro(limite - usado)}</b></small></div>` : ''}
        </div>
        <div class="cc-corpo">
          <div class="fatnav">
            <span style="display:flex;align-items:center;gap:6px">
              <button class="seta" data-k="${k.id}" data-ir="${U.somarMes(fat, -1)}" aria-label="Fatura anterior">‹</button>
              <b>Fatura de ${U.nomeMes(fat)}</b>
              <button class="seta" data-k="${k.id}" data-ir="${U.somarMes(fat, 1)}" aria-label="Próxima fatura">›</button>
              <button class="seta" data-grade="${k.id}|${fat}" aria-label="Escolher a fatura no calendário" title="Escolher no calendário">📅</button>
            </span>
            <span class="pill ${fa.situacao}">${rotSit}</span>
          </div>
          <div class="fat-num">
            <div><small>Total</small><b class="n">${U.dinheiro(fa.total)}</b></div>
            <div><small>Pago</small><b class="n">${U.dinheiro(fa.pago)}</b></div>
            <div><small>Fecha</small><b class="n">${U.dataCurta(fa.fecha)}</b></div>
            <div><small>Vence</small><b class="n">${U.dataCurta(fa.vence)}</b></div>
          </div>
          ${fa.credito > .005 ? `<p class="mut" style="margin:-4px 0 10px;font-size:13px">💚 <b>Crédito de ${U.dinheiro(fa.credito)}</b> da fatura anterior (pagamento a mais ou estorno): o banco abate nesta fatura.</p>` : ''}
          ${fa.situacao === 'credito' ? `<p class="mut" style="margin:-4px 0 10px;font-size:13px">💚 Esta fatura só teve estornos: o crédito de ${U.dinheiro(-fa.total + fa.credito)} passa para a próxima.</p>` : ''}
          <div class="acoes" style="margin-bottom:10px">
            ${fa.falta > 0 ? `<button class="bt forte" data-pagar="${k.id}|${fat}">Pagar fatura (${U.dinheiro(fa.falta)})</button>` : ''}
            <button class="bt" data-compra="${k.id}|${fat}">＋ Compra neste cartão</button>
            ${Pdfs.suportado ? `<button class="bt" data-verpdf="${k.id}|${fat}" title="Abrir o PDF desta fatura guardado no seu computador${Pdfs.nomePasta() ? ` (pasta ${esc(Pdfs.nomePasta())})` : ''}">📄 Ver PDF</button>` : ''}
            <button class="bt" data-importar="${k.id}">📥 Importar faturas (PDF)</button>
            <button class="bt" data-editar="${k.id}">✏️ Editar cartão</button>
          </div>
          ${proximas.length > 1 ? `<div class="proximas" aria-label="Faturas">${proximas.map(f => { const x = Calc.fatura(k, f); return `<button data-k="${k.id}" data-ir="${f}" aria-pressed="${f === fat}"><span class="mut">${U.nomeMes(f, 'ano')}</span><b class="n">${U.dinheiro(x.total)}</b></button>`; }).join('')}</div>` : ''}
          ${fa.itens.length ? `<div class="lancs k-lista" style="margin-top:10px">${Lancamentos.cabecalho(false)}${fa.itens.map(l => Lancamentos.linha(l)).join('')}</div>` : '<p class="vazio">Nenhuma compra nesta fatura.</p>'}
          ${fa.pagamentos.length ? `<p class="mut" style="font-size:13px">Pagamentos: ${fa.pagamentos.map(p => `<a href="#" data-pgto="${esc(p.id)}">${U.dataCurta(p.data)} · ${U.dinheiro(p.valor)} (${esc(Banco.pegar(p.conta)?.nome || '')})</a>`).join(' · ')}</p>` : ''}
        </div>
      </article>`;
    }
    html += '</div>';
    const arquivados = Calc.cartoes(true).filter(k => k.arquivado);
    if (arquivados.length) html += `<p class="mut" style="font-size:13px">Cartões guardados (sem uso): ${arquivados.map(k => esc(k.nome)).join(', ')}. Para usar de novo, edite em Ajustes.</p>`;
    main.innerHTML = html;

    $('k-novo').onclick = () => K.form();
    App.ligarModo(main);
    Lancamentos.ligarCabecalho(main);
    if ($('k-ligar')) $('k-ligar').onclick = () => K.abrirLigar();
    const muda = (id, abrir) => { const s = abertos(); abrir ? s.add(id) : s.delete(id); U.pref('cartoes-abertos', [...s].join(',')); App.desenhar(); };
    main.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => muda(b.dataset.abrir, true));
    main.querySelectorAll('[data-fechar]').forEach(b => {
      b.onclick = e => { if (!e.target.closest('button,a')) muda(b.dataset.fechar, false); };
      b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); muda(b.dataset.fechar, false); } };
    });
    main.querySelectorAll('[data-grade]').forEach(b => b.onclick = () => { const [k, f] = b.dataset.grade.split('|'); K.grade(Banco.pegar(k), f); });
    main.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { escolhida[b.dataset.k] = b.dataset.ir; App.desenhar(); });
    main.querySelectorAll('[data-pagar]').forEach(b => b.onclick = () => { const [k, f] = b.dataset.pagar.split('|'); K.pagar(Banco.pegar(k), f); });
    main.querySelectorAll('[data-compra]').forEach(b => b.onclick = () => { const [k, f] = b.dataset.compra.split('|'); Lancamentos.abrir(null, {cartao: k, conta: undefined, fatura: f}); });
    main.querySelectorAll('[data-verpdf]').forEach(b => b.onclick = () => { const [k, f] = b.dataset.verpdf.split('|'); Pdfs.abrir(Banco.pegar(k), f); });
    main.querySelectorAll('[data-importar]').forEach(b => b.onclick = () => Bancos.abrir());
    main.querySelectorAll('[data-editar]').forEach(b => b.onclick = () => K.form(Banco.pegar(b.dataset.editar)));
    main.querySelectorAll('[data-pgto]').forEach(a => a.onclick = e => { e.preventDefault(); Lancamentos.abrir(Banco.pegar(a.dataset.pgto)); });
    main.querySelectorAll('.k-lista').forEach(Lancamentos.ligarCliques);
  }
};

// ---------- Ligar os pagamentos do extrato às faturas ----------
// O pagamento do cartão vem do extrato da conta. Às vezes ele entrou como despesa comum (o banco escreveu diferente)
// ou ficou na fatura do mês errado (pago antes do mês do vencimento). Aqui cada pagamento vai para a fatura
// de mesmo valor com vencimento perto da data; sem valor igual, para a fatura que vence logo depois (ou logo antes).
const PAG_FATURA = /pagamento (da |de )?fatura|fatura.*cart[aã]o|pagto.*fatura|d[eé]bito autom[aá]tico (do )?cart[aã]o/i;
K.ligarPagamentos = function (lancs = Calc.lancs()) {
  const mudancas = [];
  const cartoes = Calc.cartoes(true);
  if (!cartoes.length) return mudancas;
  const dia = d => Date.parse(d + 'T12:00') / 864e5;
  for (const k of cartoes) {
    // Pagamentos deste cartão: os já marcados + despesas da conta que paga o cartão com cara de pagamento de fatura
    const pags = lancs.filter(l => (l.natureza === 'fatura' && l.cartao === k.id)
      || (l.natureza === 'despesa' && !l.cartao && l.conta && l.conta === k.contaPag && PAG_FATURA.test(l.desc || '') && !/nubank|nu pagamentos/i.test(l.desc || '')
          && cartoes.filter(c => c.contaPag === l.conta).length === 1))
      .sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
    if (!pags.length) continue;
    // Total de cada fatura (só compras e estornos; os pagamentos são o que estamos distribuindo)
    const totais = new Map(), comCompras = new Set();
    for (const l of lancs) if (l.cartao === k.id && l.fatura && (l.natureza === 'despesa' || l.natureza === 'receita')) {
      totais.set(l.fatura, (totais.get(l.fatura) || 0) + (l.natureza === 'despesa' ? l.valor : -l.valor));
      comCompras.add(l.fatura);
    }
    // Faturas possíveis: as que têm compras, as dos pagamentos e a do mês de cada pagamento (e as vizinhas)
    const meses = new Set([...totais.keys(), ...pags.filter(p => p.fatura).map(p => p.fatura)]);
    for (const p of pags) for (const i of [-1, 0, 1]) meses.add(U.somarMes(U.mesDe(p.data), i));
    const fats = [...meses].sort()
      .map(f => ({f, total: U.cent(totais.get(f) || 0), venc: dia(U.vencimentoFatura(k, f)), pago: 0, semCompras: !comCompras.has(f)}));
    const falta = x => U.cent(x.total - x.pago);
    const destino = new Map();
    const fat = f => { let x = fats.find(y => y.f === f); if (!x) { x = {f, total: U.cent(totais.get(f) || 0), venc: dia(U.vencimentoFatura(k, f)), pago: 0, semCompras: !comCompras.has(f)}; fats.push(x); } return x; };
    // 0ª volta: a ficha do PDF diz quais pagamentos o banco recebeu no período da fatura F.
    // Ele usa primeiro para quitar a fatura anterior (F−1); o que passa disso abate as compras de F (antecipação).
    for (const ficha of Banco.de('faturainfo').filter(x => x.cartao === k.id).sort((a, b) => a.fatura < b.fatura ? -1 : 1)) {
      let resta = Math.max(0, ficha.anterior || 0);
      const lista = [...(ficha.pagamentos || [])].sort((a, b) => (Math.abs(b.valor - resta) < .01) - (Math.abs(a.valor - resta) < .01) || (a.data < b.data ? -1 : 1));
      for (const lp of lista) {
        const p = pags.find(x => !destino.has(x) && Math.abs(x.valor - lp.valor) < .01 && Math.abs(dia(x.data) - dia(lp.data)) <= 3);
        if (!p) { resta = Math.max(0, U.cent(resta - lp.valor)); continue; }
        // Sem "fatura anterior" no PDF (Inter novo): pagamento perto do vencimento da anterior é dela
        // (também quando falta o PDF da anterior: ele pagou compras que o app não conhece)
        const ant = fat(U.somarMes(ficha.fatura, -1));
        const daAnterior = resta > .01 || (!ficha.anterior && (falta(ant) > .009 || ant.semCompras) && Math.abs(dia(p.data) - ant.venc) <= 5);
        const alvo = daAnterior ? ant : fat(ficha.fatura);
        resta = Math.max(0, U.cent(resta - lp.valor));
        alvo.pago = U.cent(alvo.pago + p.valor); destino.set(p, alvo);
      }
    }
    // 1ª volta: pagamento com o valor exato do total de uma fatura com vencimento perto
    for (const p of pags) {
      if (destino.has(p)) continue;
      const d = dia(p.data);
      const alvo = fats.filter(x => x.venc >= d - 25 && x.venc <= d + 40 && x.pago === 0 && Math.abs(x.total - p.valor) < .01)
        .sort((a, b) => Math.abs(a.venc - d) - Math.abs(b.venc - d))[0];
      if (alvo) { alvo.pago = U.cent(alvo.pago + p.valor); destino.set(p, alvo); }
    }
    // 2ª volta: o resto (antecipação, pagamento parcial, fatura paga em duas vezes): vai para a fatura
    // que ainda falta pagar, a que vence primeiro a partir da data (de preferência a que fica exata)
    // Fatura sem compras importadas (falta o PDF) com vencimento até 5 dias da data: o pagamento é dela
    for (const p of pags) {
      if (destino.has(p)) continue;
      const d = dia(p.data);
      const alvo = fats.filter(x => x.semCompras && Math.abs(x.venc - d) <= 5).sort((a, b) => Math.abs(a.venc - d) - Math.abs(b.venc - d))[0];
      if (alvo && !fats.some(x => !x.semCompras && x.venc >= d - 3 && x.venc <= d + 40 && Math.abs(x.total - x.pago - p.valor) < .01)) { alvo.pago = U.cent(alvo.pago + p.valor); destino.set(p, alvo); }
    }
    // (antes: os que fecham exatamente o que falta numa fatura, repetindo enquanto encaixar)
    for (let mexeu = true; mexeu;) {
      mexeu = false;
      for (const p of pags) {
        if (destino.has(p)) continue;
        const d = dia(p.data);
        const alvo = fats.filter(x => x.venc >= d - 3 && x.venc <= d + 70 && falta(x) > .009 && Math.abs(falta(x) - p.valor) < .01).sort((a, b) => a.venc - b.venc)[0];
        if (alvo) { alvo.pago = U.cent(alvo.pago + p.valor); destino.set(p, alvo); mexeu = true; }
      }
    }
    for (const p of pags) {
      if (destino.has(p)) continue;
      const d = dia(p.data);
      const abertas = fats.filter(x => x.venc >= d - 3 && x.venc <= d + 70 && falta(x) > .009);
      let alvo = abertas.find(x => Math.abs(falta(x) - p.valor) < .01) || abertas.sort((a, b) => a.venc - b.venc)[0];
      if (!alvo && p.natureza === 'fatura') alvo = fats.find(x => x.f === p.fatura);   // não achou: deixa onde está
      alvo ||= fats.filter(x => x.venc >= d - 25 && x.venc <= d + 40).sort((a, b) => Math.abs(a.venc - d) - Math.abs(b.venc - d))[0];
      if (!alvo) continue;
      alvo.pago = U.cent(alvo.pago + p.valor); destino.set(p, alvo);
    }
    for (const [p, alvo] of destino) {
      if (p.natureza === 'fatura' && p.fatura === alvo.f) continue;
      const depois = {...p, natureza: 'fatura', cartao: k.id, fatura: alvo.f};
      delete depois.cat; delete depois.pago;
      mudancas.push({antes: U.copia(p), depois});
    }
  }
  return mudancas;
};

// ---------- Parcelas previstas ----------
// Pela última fatura em PDF de cada cartão, as parcelas que ainda faltam ("Panini - 1/10" → 2/10 a 10/10)
// viram lançamentos "previstos" nas próximas faturas. Parcela antecipada (já cobrada) não entra.
// Quando o PDF da fatura chegar, a prevista junta com a do banco; a que não vier é apagada.
const ePrevista = l => !!l.prevista;
K.previstas = function () {
  const criar = [], apagar = [];
  for (const k of Calc.cartoes(true)) {
    const doCartao = Calc.lancs().filter(l => l.cartao === k.id);
    const pdf = doCartao.filter(l => /pdf-/.test(l.fitid || ''));
    if (!pdf.length) continue;
    const ultima = pdf.reduce((m, l) => l.fatura > m ? l.fatura : m, '');
    const naUltima = pdf.filter(l => l.fatura === ultima && l.natureza === 'despesa');
    // Parcelas já cobradas nesta fatura (normais e antecipadas), por compra
    const cobradas = new Map();
    const chave = (p, v) => `${p.base}|${p.de}|${Math.round(v * 100)}`;
    for (const l of naUltima) { const p = Faturas.parcela(l.desc); if (p) { const c = chave(p, l.valor); if (!cobradas.has(c)) cobradas.set(c, new Set()); cobradas.get(c).add(p.n); } }
    const quero = new Map();
    for (const l of naUltima) {
      const p = Faturas.parcela(l.desc);
      if (!p || p.antecipada) continue;
      const ja = cobradas.get(chave(p, l.valor));
      for (let j = p.n + 1, i = 1; j <= p.de; j++, i++) {
        if (ja.has(j)) continue;
        const id = `pv-${l.id}-${j}`;
        const desc = l.desc.replace(/(parcela\s*)(\d{1,2})(\s*(?:\/|de)\s*)(\d{1,2})/i, (t, a, n, b, de) => a + String(j).padStart(n.length, '0') + b + de)
          .replace(/(\s-\s)(\d{1,2})\/(\d{1,2})\s*$/, (t, a, n, de) => `${a}${j}/${de}`);
        quero.set(id, {id, tipo: 'lanc', natureza: 'despesa', prevista: true, cartao: k.id, fatura: U.somarMes(ultima, i),
          data: U.somarMesData(l.data, i), valor: l.valor, desc, ...(l.nome ? {nome: l.nome} : {}), cat: l.cat || '', parc: {n: j, de: p.de, grupo: `pv-${l.id}`}});
      }
    }
    for (const x of quero.values()) if (!Banco.pegar(x.id)) criar.push(x);
    // Previstas que não valem mais: de faturas que já vieram em PDF, ou que sumiram da conta (antecipadas)
    for (const l of doCartao.filter(ePrevista)) if (l.fatura <= ultima || !quero.has(l.id)) apagar.push(l);
  }
  return {criar, apagar};
};

// Tudo o que falta acertar nas faturas: parcelas previstas e pagamentos
K.acertos = function () {
  const pv = K.previstas();
  const sai = new Set(pv.apagar.map(l => l.id));
  const lancs = [...Calc.lancs().filter(l => !sai.has(l.id)), ...pv.criar];
  return {previstas: pv, pagamentos: K.ligarPagamentos(lancs)};
};
K.aplicarAcertos = async function (a = K.acertos()) {
  await Banco.salvar([...a.previstas.criar, ...a.pagamentos.map(x => x.depois)]);
  await Banco.apagar(a.previstas.apagar.map(l => l.id));
  return async () => {
    await Banco.apagar(a.previstas.criar.map(l => l.id));
    await Banco.salvar([...a.previstas.apagar.map(U.copia), ...a.pagamentos.map(x => x.antes)]);
  };
};
K.abrirLigar = function () {
  const a = K.acertos(), m = a.pagamentos, pv = a.previstas;
  if (!m.length && !pv.criar.length && !pv.apagar.length) return U.toast('As faturas já estão certas');
  const viraram = m.filter(x => x.antes.natureza !== 'fatura').length;
  const porFatura = new Map();
  for (const l of pv.criar) { const c = `${l.cartao}|${l.fatura}`; porFatura.set(c, U.cent((porFatura.get(c) || 0) + l.valor)); }
  Dlg.abrir({
    titulo: '🔧 Acertar as faturas',
    largo: true,
    textoSalvar: 'Acertar',
    corpo: `${pv.criar.length || pv.apagar.length ? `<p style="margin:0 0 6px"><b>📅 Parcelas que ainda vão vir</b> (pela última fatura em PDF):
        ${pv.criar.length ? `${pv.criar.length} parcelas previstas` : ''}${pv.apagar.length ? `${pv.criar.length ? ', ' : ''}${pv.apagar.length} previstas que não valem mais saem` : ''}.</p>
      ${porFatura.size ? `<div class="acoes" style="gap:6px;margin-bottom:12px">${[...porFatura].sort((x, y) => x[0] < y[0] ? -1 : 1).map(([c, v]) => { const [k, f] = c.split('|');
        return `<span class="pill" style="height:28px;font-size:13px">${esc(Banco.pegar(k)?.nome || '')} · ${U.nomeMes(f, 'ano')}: <b style="color:var(--ink)">${U.dinheiro(v)}</b></span>`; }).join('')}</div>` : ''}` : ''}
      ${m.length ? `<p style="margin:0 0 8px"><b>🔗 Pagamentos</b>: cada pagamento do extrato vai para a fatura certa (valor igual; o que sobra, como antecipação de parcelas, vai para a próxima que falta pagar).
        ${viraram ? `<b>${viraram}</b> estavam como despesa comum e viram pagamento de fatura (não contam mais como gasto).` : ''}</p>
      <div class="previa"><table class="tabela"><thead><tr><th>Pagamento</th><th>Data</th><th>Valor</th><th>Antes</th><th>Vai para</th></tr></thead><tbody>
      ${m.map(x => `<tr><td>${esc(x.antes.desc)}</td><td>${U.dataBR(x.antes.data)}</td><td class="n">${U.dinheiro(x.antes.valor)}</td>
        <td>${x.antes.natureza === 'fatura' ? `fatura ${U.nomeMes(x.antes.fatura, 'ano')}` : 'despesa'}</td>
        <td><b>${esc(Banco.pegar(x.depois.cartao)?.nome || '')}</b> · ${U.nomeMes(x.depois.fatura, 'ano')}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`,
    salvar: async () => {
      const desfazer = await K.aplicarAcertos(a);
      U.toast(`Faturas acertadas${pv.criar.length ? `: ${pv.criar.length} parcelas previstas` : ''}${m.length ? `${pv.criar.length ? ',' : ':'} ${m.length} pagamentos` : ''}`, desfazer);
    }
  });
};

// ---------- Calendário das faturas ----------
// Grade com os anos e os 12 meses: valor e cor da situação de cada fatura. Toque num mês para ir até ele.
K.grade = function (k, atualSel) {
  if (!k) return;
  const faturas = Calc.faturasDoCartao(k);
  const anos = [];
  const ini = +(faturas[0] || atualSel).slice(0, 4), fim = Math.max(+faturas[faturas.length - 1].slice(0, 4), +atualSel.slice(0, 4));
  for (let a = fim; a >= ini; a--) anos.push(a);
  const tem = new Set(faturas);
  const curto = v => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('pt-BR', {maximumFractionDigits: Math.abs(v) >= 1e4 ? 0 : 1}) + 'k' : Math.round(v).toLocaleString('pt-BR');
  Dlg.abrir({
    titulo: `📅 Faturas · ${k.nome}`,
    largo: true,
    textoSalvar: 'Fechar',
    corpo: `<div class="legenda" style="flex-wrap:wrap"><span style="--c:var(--ok)">paga</span><span style="--c:var(--s1)">aberta</span><span style="--c:var(--perto)">fechada</span><span style="--c:var(--passou)">vencida</span><span style="--c:var(--line)">sem compras</span></div>
      <div class="grade-fat">${anos.map(a => `<div class="gf-ano">${a}</div>${Array.from({length: 12}, (_, i) => {
        const f = `${a}-${String(i + 1).padStart(2, '0')}`;
        const x = tem.has(f) ? Calc.fatura(k, f) : null;
        const sit = x ? x.situacao : 'vazia';
        return `<button type="button" class="gf-mes s-${sit}${f === atualSel ? ' atual' : ''}" data-mes="${f}" title="${U.nomeMes(f)}${x ? ` · ${U.dinheiro(x.total)} · ${ROT_SIT[sit]}` : ' · sem compras'}">
          <span>${U.MESES[i].slice(0, 3)}</span><b class="n">${x && (x.total || x.pago) ? curto(x.total) : '–'}</b></button>`; }).join('')}`).join('')}</div>`,
    aoAbrir() {
      document.querySelectorAll('.gf-mes').forEach(b => b.onclick = () => { escolhida[k.id] = b.dataset.mes; Dlg.fechar(); App.desenhar(); });
      document.querySelector('.gf-mes.atual')?.scrollIntoView({block: 'center'});
    },
    salvar: async () => {}
  });
};

// Pagar uma fatura: cria um lançamento "fatura" que tira o dinheiro da conta.
// Não conta como gasto do mês (os gastos são as compras, uma por uma).
K.pagar = function (k, fat, existente) {
  if (!k) return;
  const fa = Calc.fatura(k, fat);
  const contas = Calc.contas();
  if (!contas.length) return U.toast('Cadastre uma conta para pagar a fatura');
  const x = existente || {data: U.hoje(), valor: fa.falta, conta: k.contaPag || contas[0].id};
  Dlg.abrir({
    titulo: `Pagar fatura ${k.nome}`,
    corpo: `<div class="campos">
      <p class="largo" style="margin:0">Fatura de <b>${U.nomeMes(fat)}</b>: total ${U.dinheiro(fa.total)}, já pago ${U.dinheiro(fa.pago - (existente?.valor || 0))}. Vence em ${U.dataBR(fa.vence)}.</p>
      <label class="largo">Valor pago<input id="p-valor" class="valor-grande n" inputmode="decimal" value="${U.numero(x.valor)}" autofocus><span class="dica-c">Pagou só uma parte? Escreva o valor; o resto continua aparecendo como "a pagar".</span></label>
      <label>Data<input id="p-data" type="date" value="${x.data}"></label>
      <label>Saiu da conta<select id="p-conta">${Calc.contas(true).filter(c => !c.arquivada || c.id === x.conta).map(c => `<option value="${c.id}"${c.id === x.conta ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    </div>`,
    textoSalvar: existente ? 'Salvar' : 'Pagar',
    salvar: async () => {
      const l = {...(existente || {id: U.novoId('l'), tipo: 'lanc'}), natureza: 'fatura', cartao: k.id, fatura: fat,
        valor: Dlg.dinheiro('p-valor'), data: Dlg.v('p-data'), conta: Dlg.v('p-conta'), desc: `Fatura ${k.nome} ${U.nomeMes(fat, 'ano')}`};
      const antes = U.copia(existente);
      await Banco.salvar(l);
      U.toast(existente ? 'Pagamento alterado' : 'Fatura paga', () => antes ? Banco.salvar(antes) : Banco.apagar(l.id));
    },
    apagar: existente ? async () => { const c = U.copia(existente); await Banco.apagar(existente.id); U.toast('Pagamento apagado', () => Banco.salvar(c)); } : null
  });
};

// Cadastro do cartão
K.form = function (k) {
  const x = k || {fechamento: 1, vencimento: 10};
  Dlg.abrir({
    titulo: k ? 'Editar cartão' : 'Novo cartão de crédito',
    corpo: `<div class="campos">
      <label class="largo">Nome<input id="k-nome" value="${esc(x.nome || '')}" placeholder="Ex.: Nubank, Itaú Visa" autofocus></label>
      <label>Dia do fechamento<input id="k-fecha" type="number" min="1" max="31" inputmode="numeric" value="${x.fechamento}"><span class="dica-c">Compras a partir desse dia vão para a fatura seguinte</span></label>
      <label>Dia do vencimento<input id="k-vence" type="number" min="1" max="31" inputmode="numeric" value="${x.vencimento}"></label>
      <label>Limite<input id="k-limite" inputmode="decimal" value="${x.limite ? U.numero(x.limite) : ''}" placeholder="opcional"></label>
      <label>Cor<select id="k-cor">${opcoesCor(x)}</select></label>
      <label>Paga com a conta<select id="k-conta">${Calc.contas().map(c => `<option value="${c.id}"${c.id === x.contaPag ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
      ${k ? `<label class="check largo"><input type="checkbox" id="k-arq"${x.arquivado ? ' checked' : ''}> Guardar o cartão (não uso mais: some das listas, mas o histórico fica)</label>` : ''}
    </div>`,
    salvar: async () => {
      const nome = Dlg.v('k-nome');
      if (!nome) throw new Error('Escreva o nome do cartão');
      const dia = id => { const n = parseInt(Dlg.v(id)); if (!(n >= 1 && n <= 31)) throw new Error('O dia precisa ser de 1 a 31'); return n; };
      const lim = Dlg.v('k-limite') ? Dlg.dinheiro('k-limite', 'o limite', true) : 0;
      const novo = {...x, id: x.id || U.novoId('k'), tipo: 'cartao', nome, fechamento: dia('k-fecha'), vencimento: dia('k-vence'), limite: lim, contaPag: Dlg.v('k-conta'), arquivado: k ? Dlg.v('k-arq') : false, cor: Dlg.v('k-cor')};
      if (!novo.cor) delete novo.cor;
      const antes = U.copia(k);
      await Banco.salvar(novo);
      U.toast(k ? 'Cartão salvo' : 'Cartão cadastrado', () => antes ? Banco.salvar(antes) : Banco.apagar(novo.id));
    },
    apagar: k && !Calc.lancs().some(l => l.cartao === k.id) && !Banco.de('recorrente').some(r => r.cartao === k.id)
      ? async () => { const c = U.copia(k); await Banco.apagar(k.id); U.toast('Cartão apagado', () => Banco.salvar(c)); } : null
  });
};
}
