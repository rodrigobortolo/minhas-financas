// Aba Relatórios: olhar para trás num período maior que um mês.
//   1. Resumo do período (entradas, saídas, sobra, quanto guardou, média por mês)
//   2. Ano a ano
//   3. Entradas × saídas mês a mês (ou ano a ano, quando o período é longo)
//   4. Gastos por categoria, comparando com o período anterior do mesmo tamanho
//   5. Onde mais gastou (lojas e pessoas)
//   6. Proventos (dividendos e juros das ações)
// Conta como no resto do app: compra no cartão entra no mês da fatura; transferência e pagamento de fatura não contam.
{
const Rel = window.Relatorios = {};

const PERIODOS = {ano: 'Este ano', '12m': 'Últimos 12 meses', passado: 'Ano passado', tudo: 'Tudo'};

// Uma passada nos lançamentos: soma por mês, por categoria e por loja
function juntar(contaId) {
  const meses = new Map();     // mes → {entra, sai}
  const cats = new Map();      // mes → Map(cat → gasto)
  const lojas = [];            // {mes, nome, valor, data, chave}
  const prov = new Map();      // mes → proventos
  const idProv = new Set(Calc.categorias('receita').filter(c => /provento|dividend/.test(U.simples(c.nome))).map(c => c.id));
  for (const l of Calc.lancs()) {
    if (!Calc.pertence(l, contaId)) continue;
    const mes = Calc.mesRef(l);
    const m = meses.get(mes) || {entra: 0, sai: 0};
    let gasto = 0;
    if (l.natureza === 'receita' && !l.cartao) { m.entra += l.valor; if (idProv.has(l.cat)) prov.set(mes, (prov.get(mes) || 0) + l.valor); }
    else if (l.natureza === 'despesa') gasto = l.valor;
    else if (l.natureza === 'receita' && l.cartao) gasto = -l.valor;   // estorno no cartão
    else continue;
    m.sai += gasto;
    meses.set(mes, m);
    if (gasto) {
      const c = cats.get(mes) || new Map();
      c.set(l.cat || '', (c.get(l.cat || '') || 0) + gasto);
      cats.set(mes, c);
      if (l.natureza === 'despesa') lojas.push({mes, l, valor: l.valor});
    }
  }
  return {meses, cats, lojas, prov, temProv: idProv.size > 0};
}

// Lista de meses do período escolhido
function periodo(p, ano, primeiro) {
  const hoje = U.mesDe(U.hoje()), esteAno = +hoje.slice(0, 4);
  let ini, fim = hoje;
  if (p === 'ano') ini = `${esteAno}-01`;
  else if (p === '12m') ini = U.somarMes(hoje, -11);
  else if (p === 'passado') { ini = `${esteAno - 1}-01`; fim = `${esteAno - 1}-12`; }
  else if (/^\d{4}$/.test(p)) { ini = `${p}-01`; fim = `${p}-12`; }
  else ini = primeiro || hoje;
  if (ini > fim) ini = fim;
  const lista = [];
  for (let m = ini; m <= fim; m = U.somarMes(m, 1)) lista.push(m);
  return lista;
}

const pct = (a, b) => b ? Math.round((a - b) / b * 100) : null;
// Seta de quanto mudou. Gasto subir é ruim (vermelho); entrada subir é bom (verde)
const seta = (v, subirEhBom) => v === null ? '<span class="mut">novo</span>' : v === 0 ? '<span class="mut">=</span>'
  : `<span style="color:${(v > 0) === !!subirEhBom ? 'var(--ok)' : 'var(--passou)'}">${v > 0 ? '▲' : '▼'} ${Math.abs(v)}%</span>`;

// Nome da loja/pessoa para juntar: o nome legível, ou a parte da descrição do banco que diz quem é
function quem(l) {
  if (l.nome) return {chave: U.simples(l.nome), nome: l.nome};
  const ch = Regras.chave(l.desc || '');
  const nome = ch ? ch.split(' ').map(w => w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w).join(' ') : (l.desc || 'Sem descrição');
  return {chave: U.simples(nome), nome, busca: ch};
}

Telas.relatorios = {
  usaMes: false,
  desenhar(main) {
    const usadas = new Set(Calc.lancs().flatMap(l => [l.conta, l.destino, l.cartao && Banco.pegar(l.cartao)?.contaPag]));
    const todas = Calc.contas().filter(c => usadas.has(c.id) || +c.saldoInicial);
    let sel = U.pref('rel-conta');
    if (sel && !todas.some(c => c.id === sel)) sel = '';
    const contaSel = sel ? Banco.pegar(sel) : null;
    const d = juntar(sel);
    const comDados = [...d.meses.keys()].filter(m => m <= U.mesDe(U.hoje())).sort();
    const anos = [...new Set(comDados.map(m => m.slice(0, 4)))].sort().reverse();
    let p = U.pref('rel-periodo') || 'ano';
    if (!PERIODOS[p] && !anos.includes(p)) p = 'ano';
    const meses = periodo(p, null, comDados[0]);
    const n = meses.length;
    const anteriores = meses.map(m => U.somarMes(m, -n));
    const cor = contaSel ? Calc.corDe(contaSel) : '';

    // --- 1. Resumo ---
    const soma = lista => lista.reduce((t, m) => { const x = d.meses.get(m); if (x) { t.entra += x.entra; t.sai += x.sai; } return t; }, {entra: 0, sai: 0});
    const tot = soma(meses), ant = soma(anteriores);
    const semAnterior = p === 'tudo' || !anteriores.some(m => d.meses.has(m));
    const sobra = U.cent(tot.entra - tot.sai);
    const guardou = tot.entra > 0 ? Math.round(sobra / tot.entra * 100) : 0;
    const comMov = meses.filter(m => d.meses.has(m)).length || 1;
    const pior = meses.map(m => [m, d.meses.get(m)?.sai || 0]).sort((a, b) => b[1] - a[1])[0];

    // --- 2. Ano a ano ---
    const porAno = new Map();
    for (const m of comDados) {
      const a = m.slice(0, 4), x = d.meses.get(m), t = porAno.get(a) || {entra: 0, sai: 0, meses: 0};
      t.entra += x.entra; t.sai += x.sai; t.meses++; porAno.set(a, t);
    }
    const linhasAno = [...porAno].sort((a, b) => b[0] < a[0] ? -1 : 1);
    const maiorAno = Math.max(1, ...linhasAno.map(([, t]) => Math.max(t.entra, t.sai)));

    // --- 3. Mês a mês (período longo: por ano) ---
    const longo = n > 24;
    const colunas = longo
      ? [...new Set(meses.map(m => m.slice(0, 4)))].map(a => { const t = soma(meses.filter(m => m.startsWith(a))); return {mes: `${a}-01`, rotulo: a, titulo: a, entra: U.cent(t.entra), sai: U.cent(t.sai)}; })
      : meses.map(m => ({mes: m, entra: U.cent(d.meses.get(m)?.entra || 0), sai: U.cent(d.meses.get(m)?.sai || 0)}));

    // --- 4. Categorias: este período × anterior ---
    const somaCats = lista => { const r = new Map(); for (const m of lista) for (const [c, v] of d.cats.get(m) || []) r.set(c, (r.get(c) || 0) + v); return r; };
    const cAt = somaCats(meses), cAn = somaCats(anteriores);
    const catLinhas = [...new Set([...cAt.keys(), ...cAn.keys()])].map(c => ({cat: c, agora: U.cent(cAt.get(c) || 0), antes: U.cent(cAn.get(c) || 0)}))
      .filter(x => x.agora > 0.004 || x.antes > 0.004).sort((a, b) => b.agora - a.agora || b.antes - a.antes);
    const maiorCat = Math.max(1, ...catLinhas.map(x => x.agora));

    // --- 5. Onde mais gastou ---
    const noPer = new Set(meses);
    const grupos = new Map();
    for (const x of d.lojas) {
      if (!noPer.has(x.mes)) continue;
      const q = quem(x.l);
      const g = grupos.get(q.chave) || {nome: q.nome, busca: q.busca || x.l.nome, total: 0, vezes: 0, ultima: ''};
      g.total += x.valor; g.vezes++; if (x.l.data > g.ultima) g.ultima = x.l.data;
      grupos.set(q.chave, g);
    }
    const top = [...grupos.values()].sort((a, b) => b.total - a.total).slice(0, 15);
    const totGasto = top.length ? tot.sai : 1;

    // --- 6. Proventos ---
    const provMeses = meses.map(m => ({mes: m, v: U.cent(d.prov.get(m) || 0)}));
    const provTot = U.cent(provMeses.reduce((t, x) => t + x.v, 0));
    const provAnos = new Map();
    for (const [m, v] of d.prov) { if (m > U.mesDe(U.hoje())) continue; const a = m.slice(0, 4); provAnos.set(a, (provAnos.get(a) || 0) + v); }

    const nomePer = PERIODOS[p] || `Ano ${p}`;
    main.innerHTML = `
      <h2 class="tit" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">Relatórios
        ${todas.length > 1 ? `<div class="seg seg-contas" role="group" aria-label="Qual conta ver">
          <button data-conta="" aria-pressed="${!sel}">Todas</button>
          ${todas.map(c => `<button data-conta="${c.id}" aria-pressed="${c.id === sel}" style="--cor:${Calc.corDe(c) || 'var(--mut)'}"><span class="ponto"></span> ${esc(c.nome)}</button>`).join('')}
        </div>` : ''}</h2>
      <div class="acoes" style="margin:-4px 0 12px">
        <div class="seg seg-rolar" role="group" aria-label="Período">${Object.entries(PERIODOS).map(([k, t]) => `<button data-per="${k}" aria-pressed="${p === k}">${t}</button>`).join('')}</div>
        ${anos.length ? `<select id="r-ano" aria-label="Escolher um ano" style="height:40px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:0 8px;font-weight:600">
          <option value="">Escolher ano…</option>${anos.map(a => `<option${a === p ? ' selected' : ''}>${a}</option>`).join('')}</select>` : ''}
        <span class="mut" style="font-size:13px">${U.nomeMes(meses[0], 'ano')} a ${U.nomeMes(meses[n - 1], 'ano')} · ${n} ${n === 1 ? 'mês' : 'meses'}</span>
      </div>
      ${!comDados.length ? '<p class="vazio">Ainda não há lançamentos para mostrar relatórios.</p>' : `
      <div class="kpis"${cor ? ` style="--cor:${cor}"` : ''}>
        <div class="kpi"><small>Entrou</small><b class="n entra">${U.dinheiro(tot.entra)}</b><span>${semAnterior ? '&nbsp;' : `${seta(pct(tot.entra, ant.entra), true)} vs. período anterior`}</span></div>
        <div class="kpi"><small>Saiu</small><b class="n">${U.dinheiro(tot.sai)}</b><span>${semAnterior ? '&nbsp;' : `${seta(pct(tot.sai, ant.sai))} vs. período anterior`}</span></div>
        <div class="kpi sobra"><small>Sobrou</small><b class="n">${U.dinheiro(sobra)}</b><span>${tot.entra > 0 ? `guardou ${guardou}% do que entrou` : ''}</span></div>
      </div>
      <div class="grade" style="margin-top:12px">
        <section class="caixa largo">
          <h3>Resumo: ${esc(nomePer)}</h3>
          <div class="item"><div><div class="t">Gasto médio por mês</div><div class="s">${comMov} ${comMov === 1 ? 'mês' : 'meses'} com movimento</div></div><div class="v n">${U.dinheiro(tot.sai / comMov)}</div></div>
          <div class="item"><div><div class="t">Entrada média por mês</div></div><div class="v n entra">${U.dinheiro(tot.entra / comMov)}</div></div>
          ${pior && pior[1] > 0 ? `<div class="item"><div><div class="t">Mês que mais gastou</div><div class="s">${U.maiuscula(U.nomeMes(pior[0]))}</div></div><div class="v n">${U.dinheiro(pior[1])}</div></div>` : ''}
          ${semAnterior ? '' : `<div class="item"><div><div class="t">Período anterior</div><div class="s">${U.nomeMes(anteriores[0], 'ano')} a ${U.nomeMes(anteriores[n - 1], 'ano')}</div></div>
            <div class="v n" style="font-size:14px">entrou ${U.dinheiro(ant.entra)}<br>saiu ${U.dinheiro(ant.sai)}</div></div>`}
        </section>
        <section class="caixa largo">
          <h3>Entradas × saídas <small>${longo ? 'por ano' : 'por mês'}</small></h3>
          ${Graficos.meses(colunas, {largo: innerWidth > 700})}
        </section>
        <section class="caixa largo">
          <h3>Gastos por categoria <small>${esc(nomePer)}${semAnterior ? '' : ' × período anterior'}</small></h3>
          ${catLinhas.length ? `<div class="previa" style="max-height:none"><table class="tabela rel-cat"><thead><tr><th>Categoria</th><th></th><th>${semAnterior ? 'Total' : 'Agora'}</th>${semAnterior ? '<th>% dos gastos</th>' : '<th>Antes</th><th>Mudou</th>'}</tr></thead><tbody>
            ${catLinhas.map(x => { const c = x.cat ? Calc.cat(x.cat) : {icone: '❔', nome: 'Sem categoria'}; return `<tr data-cat="${esc(x.cat)}" style="cursor:pointer">
              <td>${c.icone || ''} ${esc(c.nome)}</td>
              <td style="width:30%"><span class="trilho" style="display:block"><i style="width:${(x.agora / maiorCat * 100).toFixed(1)}%"></i></span></td>
              <td class="n">${U.dinheiro(x.agora)}</td>${semAnterior ? `<td class="n mut">${tot.sai ? Math.round(x.agora / tot.sai * 100) : 0}%</td>` : `<td class="n mut">${U.dinheiro(x.antes)}</td><td>${x.agora && !x.antes ? '<span class="mut">novo</span>' : seta(pct(x.agora, x.antes))}</td>`}</tr>`; }).join('')}
          </tbody></table></div>` : '<p class="vazio">Nenhum gasto no período.</p>'}
        </section>
        <section class="caixa">
          <h3>Onde mais gastou <small>top ${top.length}</small></h3>
          ${top.length ? top.map((g, i) => `<div class="item" role="button" tabindex="0" data-busca="${esc(g.busca || g.nome)}" style="cursor:pointer">
            <div><div class="t">${i + 1}. ${esc(g.nome)}</div><div class="s">${g.vezes} ${g.vezes === 1 ? 'vez' : 'vezes'} · última ${U.dataBR(g.ultima)} · ${Math.round(g.total / totGasto * 100)}% dos gastos</div></div>
            <div class="v n">${U.dinheiro(g.total)}</div></div>`).join('') : '<p class="vazio">Nenhum gasto no período.</p>'}
          <p class="mut" style="font-size:12px;margin:8px 0 0">Junta pelo nome legível; sem nome, pela loja ou pessoa da descrição do banco. Toque para ver os lançamentos.</p>
        </section>
        <section class="caixa">
          <h3>Ano a ano</h3>
          <table class="tabela"><thead><tr><th>Ano</th><th>Entrou</th><th>Saiu</th><th>Sobrou</th></tr></thead><tbody>
          ${linhasAno.map(([a, t]) => `<tr data-ano="${a}" style="cursor:pointer"><td><b>${a}</b><span class="trilho duplo" style="display:block;margin-top:4px">
              <i style="width:${(t.entra / maiorAno * 100).toFixed(1)}%;background:var(--s1)"></i></span><span class="trilho" style="display:block;margin-top:2px"><i style="width:${(t.sai / maiorAno * 100).toFixed(1)}%;background:var(--s2)"></i></span></td>
            <td class="n entra">${U.dinheiro(t.entra)}</td><td class="n">${U.dinheiro(t.sai)}</td>
            <td class="n" style="color:${t.entra - t.sai < 0 ? 'var(--passou)' : 'var(--ok)'}">${U.dinheiro(t.entra - t.sai)}</td></tr>`).join('')}
          </tbody></table>
          <p class="mut" style="font-size:12px;margin:8px 0 0">Toque num ano para ver só ele.</p>
        </section>
        ${d.temProv ? `<section class="caixa largo">
          <h3>💹 Proventos <small>${esc(nomePer)}: ${U.dinheiro(provTot)}${provTot ? ` · média ${U.dinheiro(provTot / n)}/mês` : ''}</small></h3>
          ${provTot ? Graficos.meses(longo ? [...new Set(meses.map(m => m.slice(0, 4)))].map(a => ({mes: `${a}-01`, rotulo: a, titulo: a, entra: U.cent(provMeses.filter(x => x.mes.startsWith(a)).reduce((t, x) => t + x.v, 0)), sai: 0}))
            : provMeses.map(x => ({mes: x.mes, entra: x.v, sai: 0})), {so: 'Proventos', largo: innerWidth > 700}) : '<p class="vazio">Nenhum provento no período.</p>'}
          ${provAnos.size ? `<div class="acoes" style="gap:6px;margin-top:8px">${[...provAnos].sort().reverse().map(([a, v]) => `<span class="pill" style="height:28px;font-size:13px">${a}: <b style="color:var(--ink)">${U.dinheiro(v)}</b></span>`).join('')}</div>` : ''}
        </section>` : ''}
      </div>`}`;

    main.querySelectorAll('.seg-contas button').forEach(b => b.onclick = () => { U.pref('rel-conta', b.dataset.conta); App.desenhar(); });
    main.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { U.pref('rel-periodo', b.dataset.per); App.desenhar(); });
    if ($('r-ano')) $('r-ano').onchange = e => { if (e.target.value) { U.pref('rel-periodo', e.target.value); App.desenhar(); } };
    main.querySelectorAll('[data-ano]').forEach(e => e.onclick = () => { U.pref('rel-periodo', e.dataset.ano); App.desenhar(); scrollTo(0, 0); });
    // Categoria: abre os lançamentos dela no período inteiro do relatório (e não só no último mês)
    main.querySelectorAll('tr[data-cat]').forEach(e => e.onclick = () => { App.mes = meses[n - 1];
      const cat = e.dataset.cat && Banco.pegar(e.dataset.cat)?.tipo === 'categoria' ? e.dataset.cat : '*sem';
      App.irPara('lancamentos', {cat, natureza: 'despesa', de: meses[0], ate: meses[n - 1], ...(sel ? {onde: sel} : {onde: ''})}); });
    main.querySelectorAll('[data-busca]').forEach(e => {
      const ir = () => App.irPara('lancamentos', {busca: e.dataset.busca});
      e.onclick = ir; e.onkeydown = ev => { if (ev.key === 'Enter') ir(); };
    });
    main.querySelectorAll('.alvo[data-mes]').forEach(e => e.onclick = () => { if (!longo) { App.mes = e.dataset.mes; App.irPara('inicio'); } else { U.pref('rel-periodo', e.dataset.mes.slice(0, 4)); App.desenhar(); scrollTo(0, 0); } });
  }
};
Rel._juntar = juntar;
Rel._periodo = periodo;
}
