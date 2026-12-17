// Aba Início: o resumo do mês escolhido.
// Saldo do mês, contas a pagar, gastos por categoria, orçamento, últimos 6 meses e metas.
{
Telas.inicio = {
  usaMes: true,
  desenhar(main) {
    // Ver todas as contas ou só uma (Inter, Nubank…): a escolha fica guardada neste navegador
    // (conta vazia, sem lançamento e sem saldo, como a Carteira que o app cria, não ganha botão)
    const usadas = new Set(Calc.lancs().flatMap(l => [l.conta, l.destino]));
    const todas = Calc.contas().filter(c => usadas.has(c.id) || +c.saldoInicial);
    let sel = U.pref('inicio-conta');
    if (sel && !todas.some(c => c.id === sel)) sel = '';
    if (!('onde' in App.filtro)) App.filtro = {...App.filtro, onde: sel};
    const contaSel = sel ? Banco.pegar(sel) : null;
    const mes = App.mes, r = Calc.resumoMes(mes, sel), hoje = U.hoje();
    const mesAtual = mes === U.mesDe(hoje);
    const fimMes = U.diaDoMes(mes, 31);
    const contas = contaSel ? [contaSel] : todas;
    const saldoHoje = contas.reduce((t, c) => t + Calc.saldoConta(c, hoje), 0);
    const saldoPrev = contas.reduce((t, c) => t + Calc.saldoConta(c, fimMes, true), 0);
    const cor = contaSel ? Calc.corDe(contaSel) : '';

    // --- Contas a pagar (próximos 30 dias e atrasadas) ---
    const vence = Calc.aPagar(30, sel);
    const linhaPagar = x => {
      const quando = x.data < hoje ? `<span class="pill atraso">⚠ venceu ${U.dataCurta(x.data)}</span>`
        : x.data === hoje ? '<span class="pill perto">vence hoje</span>' : `<span>${diasAte(x.data)}</span>`;
      const botao = x.tipo === 'fatura'
        ? `<button class="bt peq" data-fatura="${x.cartao.id}|${x.fatura}">💳 Pagar</button>`
        : `<button class="bt peq" data-pagar="${esc(x.lanc.id)}">${x.tipo === 'receita' ? '✓ Recebi' : '✓ Paguei'}</button>`;
      const icone = x.tipo === 'fatura' ? '💳' : Calc.cat(x.lanc.cat).icone || '';
      return `<div class="item"><div><div class="t">${icone} ${esc(x.desc)}</div><div class="s">${quando}${x.aberta ? '<span class="pill aberta">fatura aberta</span>' : ''}</div></div>
        <div class="v n ${x.tipo === 'receita' ? 'entra' : ''}">${x.tipo === 'receita' ? '+' : ''}${U.dinheiro(x.valor)}<div style="margin-top:4px">${botao}</div></div></div>`;
    };

    // --- Orçamento ---
    const orc = Calc.orcamento(mes);
    const linhaOrc = o => {
      const sit = Calc.situacaoOrc(o.pct), c = Calc.cat(o.cat);
      const rot = {ok: '✓ no limite', perto: '! perto do limite', passou: '✕ passou'}[sit];
      return `<div class="item"><div class="t">${c.icone || ''} ${esc(c.nome)}</div><div class="v n">${U.dinheiro(o.gasto)} <span class="mut" style="font-weight:500">de ${U.dinheiro(o.limite)}</span></div>
        <div class="prog ${sit}"><i style="width:${Math.min(100, o.pct * 100).toFixed(1)}%"></i></div>
        <div class="s" style="grid-column:1/-1"><span class="pill ${sit}">${rot}</span><span>${o.resta >= 0 ? 'sobram ' + U.dinheiro(o.resta) : 'passou ' + U.dinheiro(-o.resta)}</span></div></div>`;
    };

    // --- 6 meses ---
    const seis = [];
    for (let i = 5; i >= 0; i--) { const m = U.somarMes(mes, -i), x = Calc.resumoMes(m, sel); seis.push({mes: m, entra: x.entra, sai: x.sai}); }

    // --- Metas ---
    const metas = Banco.de('meta').filter(m => !m.concluida);

    // Perto do fim das contas que se repetem (3 meses antes): oferece continuar por mais 12 meses
    const hz = Calc.horizonte(), faltam = (+hz.slice(0, 4) * 12 + +hz.slice(5)) - (+hoje.slice(0, 4) * 12 + +hoje.slice(5, 7));
    const avisoRec = Banco.de('recorrente').some(r => !r.fim || r.fim > hz) && faltam <= 3
      ? `<div class="caixa-sub" style="margin:8px 0;flex-direction:row;display:flex;flex-wrap:wrap;gap:8px;align-items:center">🔁 As contas que se repetem estão criadas até <b>${U.nomeMes(hz, 'ano')}</b>.
          <button class="bt peq forte" id="i-rec-mais">Continuar até ${U.nomeMes(U.somarMes(hz, 12), 'ano')}</button></div>` : '';
    main.innerHTML = `${avisoRec}
      <h2 class="tit" style="text-transform:none">Resumo de ${U.nomeMes(mes)}
        ${todas.length > 1 ? `<div class="seg seg-contas" role="group" aria-label="Qual conta ver">
          <button data-conta="" aria-pressed="${!sel}">Todas</button>
          ${todas.map(c => `<button data-conta="${c.id}" aria-pressed="${c.id === sel}" style="--cor:${Calc.corDe(c) || 'var(--mut)'}"><span class="ponto"></span> ${esc(c.nome)}</button>`).join('')}
        </div>` : ''}</h2>
      <div class="kpis"${cor ? ` style="--cor:${cor}"` : ''}>
        <div class="kpi"><small>Entradas</small><b class="n entra">${U.dinheiro(r.entra)}</b><span>${r.aReceber ? 'falta receber ' + U.dinheiro(r.aReceber) : 'tudo recebido'}</span></div>
        <div class="kpi"><small>Saídas</small><b class="n sai">${U.dinheiro(r.sai)}</b><span>${r.aPagar ? 'falta pagar ' + U.dinheiro(r.aPagar) : 'contas em dia'}</span></div>
        <div class="kpi sobra"><small>${r.sobra >= 0 ? 'Sobra do mês' : 'Faltou no mês'}</small><b class="n">${U.dinheiro(r.sobra)}</b><span>${r.entra > 0 ? `gastou ${Math.round(r.sai / r.entra * 100)}% do que entrou` : 'entradas − saídas'}</span></div>
      </div>

      <div class="grade" style="margin-top:12px">
        <section class="caixa">
          <h3>Contas a pagar <small>próximos 30 dias</small></h3>
          ${vence.length ? vence.slice(0, 8).map(linhaPagar).join('') + (vence.length > 8 ? `<p class="mut" style="margin:6px 0 0;font-size:13px">e mais ${vence.length - 8}…</p>` : '') : '<p class="vazio">Nada para pagar nos próximos 30 dias 🎉</p>'}
        </section>

        <section class="caixa">
          <h3>${contaSel ? 'Saldo da conta' : 'Saldo nas contas'} <a href="#ajustes">Contas ›</a></h3>
          ${contas.map(c => `<div class="item"><div class="t" style="--cor:${Calc.corDe(c) || 'transparent'}"><span class="ponto"></span> ${esc(c.nome)}</div><div class="v n ${Calc.saldoConta(c, hoje) < 0 ? 'sai' : ''}">${U.dinheiro(Calc.saldoConta(c, hoje))}</div></div>`).join('') || '<p class="vazio">Nenhuma conta cadastrada.</p>'}
          ${contaSel ? '' : `<div class="item"><div class="t">Total hoje</div><div class="v n">${U.dinheiro(saldoHoje)}</div></div>`}
          ${fimMes >= hoje ? `<div class="item"><div class="s">Previsto para ${U.dataBR(fimMes)} (com o que falta pagar e receber em conta)</div><div class="v n">${U.dinheiro(saldoPrev)}</div></div>` : ''}
          ${!contaSel && Calc.totalInvestido() ? `<div class="item"><div class="s">Investido (aba Metas)</div><div class="v n">${U.dinheiro(Calc.totalInvestido())}</div></div>` : ''}
        </section>

        <section class="caixa largo">
          <h3>Para onde foi o dinheiro <small>toque numa categoria para ver os gastos</small></h3>
          <div id="i-cats">${Graficos.categorias(Calc.gastosPorCategoria(mes, sel))}</div>
        </section>

        <section class="caixa">
          <h3>Orçamento <a href="#orcamento">Ajustar ›</a></h3>
          ${orc.length ? orc.slice(0, 6).map(linhaOrc).join('') : '<p class="vazio">Ainda sem orçamento. Em <a href="#orcamento">Orçamento</a> você diz quanto pode gastar por categoria.</p>'}
        </section>

        <section class="caixa">
          <h3>Últimos 6 meses</h3>
          ${seis.some(x => x.entra || x.sai) ? Graficos.meses(seis) : '<p class="vazio">O gráfico aparece quando houver lançamentos.</p>'}
        </section>

        ${metas.length ? `<section class="caixa largo"><h3>Metas <a href="#metas">Ver todas ›</a></h3>
          ${metas.slice(0, 4).map(m => { const x = Calc.meta(m); return `<div class="item"><div class="t">${m.icone || '🎯'} ${esc(m.nome)}</div><div class="v n">${U.dinheiro(x.tem)} <span class="mut" style="font-weight:500">de ${U.dinheiro(m.alvo)}</span></div><div class="prog"><i style="width:${(x.pct * 100).toFixed(1)}%"></i></div></div>`; }).join('')}
        </section>` : ''}
      </div>
      ${!mesAtual ? '' : `<p class="mut" style="font-size:13px;margin-top:16px">Dica: as setas ‹ › lá em cima trocam o mês. No computador, a tecla <b>N</b> abre um lançamento novo.</p>`}`;

    // Cliques
    if ($('i-rec-mais')) $('i-rec-mais').onclick = () => Ajustes.continuarRepetindo();
    // A conta escolhida aqui vira o filtro da aba Lançamentos
    main.querySelectorAll('.seg-contas button').forEach(b => b.onclick = () => { U.pref('inicio-conta', b.dataset.conta); App.filtro = {...App.filtro, onde: b.dataset.conta}; App.desenhar(); });
    main.querySelectorAll('[data-pagar]').forEach(b => b.onclick = () => Lancamentos.marcarPago(Banco.pegar(b.dataset.pagar)));
    main.querySelectorAll('[data-fatura]').forEach(b => b.onclick = () => { const [k, f] = b.dataset.fatura.split('|'); Cartoes.pagar(Banco.pegar(k), f); });
    const irCat = e => { const g = e.target.closest('.gbar'); if (!g || g.dataset.cat === '*outras') return; App.irPara('lancamentos', {cat: g.dataset.cat, natureza: 'despesa', ...(sel ? {onde: sel} : {})}); };
    $('i-cats').onclick = irCat;
    $('i-cats').onkeydown = e => { if (e.key === 'Enter') irCat(e); };
    main.querySelectorAll('svg.meses .alvo').forEach(a => a.onclick = () => { App.mes = a.dataset.mes; App.desenhar(); });
  }
};

function diasAte(data) {
  const n = U.diasEntre(U.hoje(), data);
  return n === 1 ? 'amanhã' : `em ${n} dias (${U.dataCurta(data)})`;
}
}
