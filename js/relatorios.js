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

const PERIODOS = {mes: 'Um mês', ano: 'Este ano', '12m': 'Últimos 12 meses', passado: 'Ano passado', tudo: 'Tudo', faixa: 'De… até…'};
const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// Uma passada nos lançamentos: soma por mês, por categoria e por loja
function juntar(contaId) {
  const meses = new Map();     // mes → {entra, sai}
  const cats = new Map();      // mes → Map(cat → gasto)
  const lojas = [];            // {mes, nome, valor, data, chave}
  const prov = new Map();      // mes → proventos
  const fixos = new Map();     // mes → gasto que se repete todo mês ou é parcela (já estava combinado)
  const porDia = new Map();    // data → gasto (para o mês sozinho e o dia da semana)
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
      if (l.natureza === 'despesa' && (l.rec || l.parc || l.prevista || /parcela\s*\d+\s*(\/|de)\s*\d+|\s-\s\d{1,2}\/\d{1,2}\b/i.test(l.desc || ''))) fixos.set(mes, (fixos.get(mes) || 0) + l.valor);
      porDia.set(l.data, (porDia.get(l.data) || 0) + gasto);
    }
  }
  return {meses, cats, lojas, prov, fixos, porDia, temProv: idProv.size > 0};
}

// Lista de meses do período escolhido
function periodo(p, ano, primeiro) {
  const hoje = U.mesDe(U.hoje()), esteAno = +hoje.slice(0, 4);
  let ini, fim = hoje;
  const ok = m => /^\d{4}-\d{2}$/.test(m || '');
  if (p === 'mes') { ini = fim = ok(U.pref('rel-mes')) ? U.pref('rel-mes') : hoje; }
  else if (p === 'faixa') { ini = ok(U.pref('rel-de')) ? U.pref('rel-de') : U.somarMes(hoje, -2); fim = ok(U.pref('rel-ate')) ? U.pref('rel-ate') : hoje; if (ini > fim) [ini, fim] = [fim, ini]; }
  else if (p === 'ano') ini = `${esteAno}-01`;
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

    const nomePer = p === 'mes' ? U.maiuscula(U.nomeMes(meses[0])) : p === 'faixa' ? `${U.nomeMes(meses[0], 'ano')} a ${U.nomeMes(meses[n - 1], 'ano')}` : PERIODOS[p] || `Ano ${p}`;

    // --- Novos: fixos × variáveis, maiores gastos, dia da semana, saldo no fim de cada mês, o que já está combinado para os próximos meses
    const fixo = U.cent(meses.reduce((t, m) => t + (d.fixos.get(m) || 0), 0)), variavel = U.cent(tot.sai - fixo);
    const maiores = d.lojas.filter(x => noPer.has(x.mes)).sort((a, b) => b.valor - a.valor).slice(0, 10);
    const semana = Array(7).fill(0), semanaN = Array(7).fill(0);
    for (const [dt, v] of d.porDia) if (noPer.has(dt.slice(0, 7)) && v > 0) { const w = new Date(dt + 'T12:00').getDay(); semana[w] += v; semanaN[w]++; }
    const maiorSem = Math.max(1, ...semana);
    const contasSaldo = contaSel ? [contaSel] : todas;
    const fimDe = m => U.diaDoMes(m, 31);
    const saldoMeses = (longo ? [...new Set(meses.map(m => m.slice(0, 4)))].map(a => ({mes: `${a}-12` > U.mesDe(U.hoje()) ? U.mesDe(U.hoje()) : `${a}-12`, rotulo: a})) : meses.map(m => ({mes: m})))
      .map(x => ({...x, saldo: U.cent(contasSaldo.reduce((t, c) => t + Calc.saldoConta(c, fimDe(x.mes) > U.hoje() ? U.hoje() : fimDe(x.mes)), 0))}));
    const mesesSobra = meses.filter(m => d.meses.has(m) && m <= U.mesDe(U.hoje()));
    const sobrouEm = mesesSobra.filter(m => d.meses.get(m).entra - d.meses.get(m).sai > 0).length;
    // Próximos 6 meses: contas que se repetem, parcelas e o que falta pagar/receber (já está combinado)
    const prox = [];
    for (let i = 1; i <= 6; i++) { const m = U.somarMes(U.mesDe(U.hoje()), i), x = d.meses.get(m); prox.push({mes: m, entra: U.cent(x?.entra || 0), sai: U.cent(x?.sai || 0), fixo: U.cent(d.fixos.get(m) || 0)}); }
    // Um mês só: gasto de cada dia
    const diasMes = n === 1 ? Array.from({length: +U.diaDoMes(meses[0], 31).slice(8)}, (_, i) => { const dt = `${meses[0]}-${String(i + 1).padStart(2, '0')}`;
      return {mes: meses[0], rotulo: String(i + 1), titulo: U.dataBR(dt), entra: 0, sai: U.cent(Math.max(0, d.porDia.get(dt) || 0))}; }) : null;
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
        ${p === 'mes' ? `<span class="acoes" style="gap:4px"><button class="bt peq" data-relmes="-1" aria-label="Mês anterior">‹</button>
          <input type="month" id="r-mes" value="${meses[0]}" aria-label="Mês" style="height:36px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:0 8px">
          <button class="bt peq" data-relmes="1" aria-label="Próximo mês">›</button></span>` : ''}
        ${p === 'faixa' ? `<span class="acoes" style="gap:4px">de <input type="month" id="r-de" value="${meses[0]}" style="height:36px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:0 8px">
          até <input type="month" id="r-ate" value="${meses[n - 1]}" style="height:36px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);padding:0 8px"></span>` : ''}
        <span class="mut" style="font-size:13px">${n === 1 ? U.maiuscula(U.nomeMes(meses[0])) : `${U.nomeMes(meses[0], 'ano')} a ${U.nomeMes(meses[n - 1], 'ano')} · ${n} meses`}</span>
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
          ${n === 1 ? '' : `<div class="item"><div><div class="t">Gasto médio por mês</div><div class="s">${comMov} ${comMov === 1 ? 'mês' : 'meses'} com movimento</div></div><div class="v n">${U.dinheiro(tot.sai / comMov)}</div></div>
          <div class="item"><div><div class="t">Entrada média por mês</div></div><div class="v n entra">${U.dinheiro(tot.entra / comMov)}</div></div>
          ${pior && pior[1] > 0 ? `<div class="item"><div><div class="t">Mês que mais gastou</div><div class="s">${U.maiuscula(U.nomeMes(pior[0]))}</div></div><div class="v n">${U.dinheiro(pior[1])}</div></div>` : ''}`}
          ${n === 1 ? `<div class="item"><div><div class="t">Gasto médio por dia</div><div class="s">${diasMes.length} dias</div></div><div class="v n">${U.dinheiro(tot.sai / diasMes.length)}</div></div>
            <div class="item"><div><div class="t">Dia que mais gastou</div><div class="s">${(() => { const x = diasMes.reduce((a, b) => b.sai > a.sai ? b : a, diasMes[0]); return x.titulo; })()}</div></div><div class="v n">${U.dinheiro(Math.max(...diasMes.map(x => x.sai)))}</div></div>` : ''}
          ${semAnterior ? '' : `<div class="item"><div><div class="t">Período anterior</div><div class="s">${U.nomeMes(anteriores[0], 'ano')} a ${U.nomeMes(anteriores[n - 1], 'ano')}</div></div>
            <div class="v n" style="font-size:14px">entrou ${U.dinheiro(ant.entra)}<br>saiu ${U.dinheiro(ant.sai)}</div></div>`}
        </section>
        <section class="caixa largo">
          <h3>${diasMes ? 'Gastos de cada dia' : 'Entradas × saídas'} <small>${diasMes ? U.nomeMes(meses[0], 'ano') : longo ? 'por ano' : 'por mês'}</small></h3>
          ${diasMes ? Graficos.meses(diasMes.map(x => ({...x, entra: x.sai, sai: 0})), {so: 'Gastos', largo: innerWidth > 700}) : Graficos.meses(colunas, {largo: innerWidth > 700})}
          ${!diasMes && mesesSobra.length > 1 ? `<p class="mut" style="font-size:13px;margin:6px 0 0">Sobrou dinheiro em <b style="color:var(--ink)">${sobrouEm} de ${mesesSobra.length}</b> meses.</p>` : ''}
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
          <h3>📌 Fixos × variáveis <small>${esc(nomePer)}</small></h3>
          ${tot.sai > 0 ? `<div class="gbar" style="cursor:default"><span class="nome">🔁 Fixos e parcelas</span><span class="trilho"><i style="width:${(fixo / tot.sai * 100).toFixed(1)}%"></i></span><span class="val">${U.dinheiro(fixo)}<small>${Math.round(fixo / tot.sai * 100)}%</small></span></div>
            <div class="gbar" style="cursor:default"><span class="nome">🛒 Variáveis</span><span class="trilho"><i style="width:${(Math.max(0, variavel) / tot.sai * 100).toFixed(1)}%;background:var(--s2)"></i></span><span class="val">${U.dinheiro(variavel)}<small>${Math.round(variavel / tot.sai * 100)}%</small></span></div>
            <p class="mut" style="font-size:12px;margin:6px 0 0">Fixos = contas que se repetem todo mês e parcelas (já estavam combinados). Variáveis = o resto, onde dá para economizar.</p>` : '<p class="vazio">Nenhum gasto no período.</p>'}
        </section>
        <section class="caixa">
          <h3>📅 Em que dia da semana gasta mais</h3>
          ${semana.some(v => v) ? [1, 2, 3, 4, 5, 6, 0].map(w => `<div class="gbar" style="cursor:default"><span class="nome">${DIAS_SEMANA[w]}</span><span class="trilho"><i style="width:${(semana[w] / maiorSem * 100).toFixed(1)}%"></i></span><span class="val">${U.dinheiro(semana[w])}<small>${semanaN[w]} dias</small></span></div>`).join('') : '<p class="vazio">Nenhum gasto no período.</p>'}
        </section>
        <section class="caixa">
          <h3>💸 Maiores gastos <small>um por um</small></h3>
          ${maiores.length ? maiores.map(x => `<div class="item" role="button" tabindex="0" data-lanc="${esc(x.l.id)}" style="cursor:pointer"><div><div class="t">${Calc.cat(x.l.cat).icone || ''} ${esc(Regras.titulo(x.l))}</div><div class="s">${U.dataBR(x.l.data)} · ${esc(Calc.cat(x.l.cat).nome)} · ${esc(Calc.onde(x.l))}</div></div><div class="v n">${U.dinheiro(x.valor)}</div></div>`).join('') : '<p class="vazio">Nenhum gasto no período.</p>'}
        </section>
        <section class="caixa">
          <h3>🏦 Saldo no fim do ${longo ? 'ano' : 'mês'} <small>${contaSel ? esc(contaSel.nome) : 'todas as contas'}</small></h3>
          ${saldoMeses.length > 1 ? Graficos.meses(saldoMeses.map(x => ({mes: x.mes, rotulo: x.rotulo || U.MESES[+x.mes.slice(5) - 1].slice(0, 3), titulo: x.rotulo || U.nomeMes(x.mes, 'ano'), entra: Math.max(0, x.saldo), sai: 0})), {so: 'Saldo'}) : `<p style="margin:4px 0;font-size:20px;font-weight:800" class="n">${U.dinheiro(saldoMeses[0]?.saldo || 0)}</p>`}
          ${saldoMeses.length > 1 ? `<p class="mut" style="font-size:13px;margin:6px 0 0">De ${U.dinheiro(saldoMeses[0].saldo)} para ${U.dinheiro(saldoMeses[saldoMeses.length - 1].saldo)} (${saldoMeses[saldoMeses.length - 1].saldo >= saldoMeses[0].saldo ? '+' : ''}${U.dinheiro(saldoMeses[saldoMeses.length - 1].saldo - saldoMeses[0].saldo)}).</p>` : ''}
        </section>
        <section class="caixa largo">
          <h3>🔮 Próximos 6 meses <small>o que já está combinado (contas que se repetem, parcelas, a receber)</small></h3>
          ${prox.some(x => x.entra || x.sai) ? `${Graficos.meses(prox, {largo: innerWidth > 700})}
            <p class="mut" style="font-size:13px;margin:6px 0 0">Já combinado: ${U.dinheiro(prox.reduce((t, x) => t + x.sai, 0))} de saídas e ${U.dinheiro(prox.reduce((t, x) => t + x.entra, 0))} de entradas. Gastos do dia a dia ainda não entram aqui.</p>` : '<p class="vazio">Nada combinado para os próximos meses.</p>'}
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
    if ($('r-mes')) $('r-mes').onchange = e => { if (e.target.value) { U.pref('rel-mes', e.target.value); App.desenhar(); } };
    main.querySelectorAll('[data-relmes]').forEach(b => b.onclick = () => { U.pref('rel-mes', U.somarMes(meses[0], +b.dataset.relmes)); App.desenhar(); });
    if ($('r-de')) $('r-de').onchange = e => { if (e.target.value) { U.pref('rel-de', e.target.value); App.desenhar(); } };
    if ($('r-ate')) $('r-ate').onchange = e => { if (e.target.value) { U.pref('rel-ate', e.target.value); App.desenhar(); } };
    main.querySelectorAll('[data-lanc]').forEach(e => { const ir = () => Lancamentos.abrir(Banco.pegar(e.dataset.lanc)); e.onclick = ir; e.onkeydown = ev => { if (ev.key === 'Enter') ir(); }; });
    if ($('r-ano')) $('r-ano').onchange = e => { if (e.target.value) { U.pref('rel-periodo', e.target.value); App.desenhar(); } };
    main.querySelectorAll('[data-ano]').forEach(e => e.onclick = () => { U.pref('rel-periodo', e.dataset.ano); App.desenhar(); scrollTo(0, 0); });
    // Categoria: abre os lançamentos dela no período inteiro do relatório (e não só no último mês)
    main.querySelectorAll('tr[data-cat]').forEach(e => e.onclick = () => { App.mes = meses[n - 1];
      const cat = e.dataset.cat && Banco.pegar(e.dataset.cat)?.tipo === 'categoria' ? e.dataset.cat : '*sem';
      App.irPara('lancamentos', {cat, natureza: 'despesa', de: meses[0], ate: meses[n - 1], ...(sel ? {onde: sel} : {onde: ''})}); });
    main.querySelectorAll('[data-busca]').forEach(e => {
      const ir = () => { App.mes = meses[n - 1]; App.irPara('lancamentos', {busca: e.dataset.busca, de: meses[0], ate: meses[n - 1], ...(sel ? {onde: sel} : {onde: ''})}); };
      e.onclick = ir; e.onkeydown = ev => { if (ev.key === 'Enter') ir(); };
    });
    main.querySelectorAll('.alvo[data-mes]').forEach(e => e.onclick = () => { if (diasMes) { App.mes = meses[0]; App.irPara('lancamentos', {onde: sel || ''}); } else if (!longo) { App.mes = e.dataset.mes; App.irPara('inicio'); } else { U.pref('rel-periodo', e.dataset.mes.slice(0, 4)); App.desenhar(); scrollTo(0, 0); } });
  }
};
Rel._juntar = juntar;
Rel._periodo = periodo;
}
