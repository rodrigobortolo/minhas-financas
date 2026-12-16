// Aba Orçamento: quanto posso gastar por mês em cada categoria.
// O limite vale para todos os meses; as barras mostram o mês escolhido lá em cima.
// Cada limite é um item {tipo: 'orcamento', id: 'o-<categoria>', cat, valor}.
{
Telas.orcamento = {
  usaMes: true,
  desenhar(main) {
    const mes = App.mes;
    const gastos = new Map(Calc.gastosPorCategoria(mes).map(x => [x.cat, x.valor]));
    const limites = new Map(Banco.de('orcamento').map(o => [o.cat, o.valor]));
    const media = Calc.mediaGastos(mes);
    const cats = Calc.categorias('despesa');
    const r = Calc.resumoMes(mes);
    let planejado = 0, gastoNoPlano = 0;
    for (const c of cats) if (limites.get(c.id) > 0) { planejado += limites.get(c.id); gastoNoPlano += gastos.get(c.id) || 0; }
    const pctTotal = planejado ? gastoNoPlano / planejado : 0, sitTotal = Calc.situacaoOrc(pctTotal);
    // Quanto do mês já passou (para comparar com quanto do orçamento já foi usado)
    const hoje = U.hoje();
    const passou = mes < U.mesDe(hoje) ? 1 : mes > U.mesDe(hoje) ? 0 : U.dia(hoje) / U.diasNoMes(mes);

    main.innerHTML = `
      <h2 class="tit">Orçamento de ${U.nomeMes(mes)} <span class="acoes"><button class="bt" id="o-sugerir" title="Preenche as categorias sem limite com a média gasta nos 3 meses anteriores">✨ Sugerir pela média</button></span></h2>
      <div class="kpis">
        <div class="kpi"><small>Planejado</small><b class="n">${U.dinheiro(planejado)}</b><span>${r.entra ? `${Math.round(planejado / r.entra * 100)}% das entradas do mês` : 'soma dos limites'}</span></div>
        <div class="kpi"><small>Gasto nessas categorias</small><b class="n">${U.dinheiro(gastoNoPlano)}</b><span>${planejado ? `${Math.round(pctTotal * 100)}% do planejado` : '&nbsp;'}</span></div>
        <div class="kpi sobra"><small>${planejado - gastoNoPlano >= 0 ? 'Ainda pode gastar' : 'Passou do planejado'}</small><b class="n">${U.dinheiro(Math.abs(planejado - gastoNoPlano))}</b><span>${passou > 0 && passou < 1 ? `${Math.round(passou * 100)}% do mês já passou` : '&nbsp;'}</span></div>
      </div>
      ${planejado ? `<div class="prog ${sitTotal}" style="margin:12px 0 4px;height:12px"><i style="width:${Math.min(100, pctTotal * 100).toFixed(1)}%"></i></div>` : ''}
      <p class="mut" style="font-size:14px">Escreva quanto pode gastar por mês em cada categoria (vale para todos os meses). Deixe vazio para não controlar. Compras no cartão contam no mês da fatura.</p>
      <div class="caixa rolar">
        <table class="tabela" id="o-tab">
          <thead><tr><th>Categoria</th><th>Limite por mês</th><th>Gasto</th><th style="width:30%"></th><th>Sobra</th></tr></thead>
          <tbody>${cats.map(c => {
            const lim = limites.get(c.id) || 0, g = gastos.get(c.id) || 0, pct = lim ? g / lim : 0, sit = Calc.situacaoOrc(pct);
            const rot = {ok: '✓', perto: '!', passou: '✕'}[sit];
            return `<tr>
              <td>${c.icone || ''} ${esc(c.nome)}</td>
              <td><input class="n" data-cat="${c.id}" inputmode="decimal" value="${lim ? U.numero(lim) : ''}" placeholder="${media.get(c.id) ? 'média ' + U.numero(media.get(c.id)) : '—'}"
                style="width:120px;height:36px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 8px;text-align:right" aria-label="Limite de ${esc(c.nome)}"></td>
              <td class="n">${U.dinheiro(g)}</td>
              <td>${lim ? `<div class="prog ${sit}" title="${Math.round(pct * 100)}%"><i style="width:${Math.min(100, pct * 100).toFixed(1)}%"></i></div>` : ''}</td>
              <td class="n">${lim ? `<span class="pill ${sit}">${rot} ${U.dinheiro(lim - g)}</span>` : ''}</td></tr>`;
          }).join('')}</tbody>
        </table>
      </div>
      ${(gastos.get('') || 0) > 0 ? `<p class="mut" style="font-size:13px">Gastos sem categoria neste mês: ${U.dinheiro(gastos.get(''))}.</p>` : ''}`;

    // Salva o limite quando sai do campo
    main.querySelectorAll('#o-tab input').forEach(inp => inp.onchange = async () => {
      const cat = inp.dataset.cat, id = 'o-' + cat, antes = U.copia(Banco.pegar(id));
      const n = inp.value.trim() ? U.lerValor(inp.value) : 0;
      if (isNaN(n) || n < 0) { U.toast('Confira o valor'); inp.focus(); return; }
      try {
        if (n > 0) await Banco.salvar({id, tipo: 'orcamento', cat, valor: U.cent(n)}); else await Banco.apagar(id);
        U.toast(`Limite de ${Calc.cat(cat).nome}: ${n > 0 ? U.dinheiro(n) : 'sem limite'}`, () => antes ? Banco.salvar(antes) : Banco.apagar(id));
      } catch (e) { U.toast('Erro: ' + e.message); }
      App.desenhar();
    });
    $('o-sugerir').onclick = async () => {
      const novos = cats.filter(c => !limites.get(c.id) && media.get(c.id) > 0).map(c => ({id: 'o-' + c.id, tipo: 'orcamento', cat: c.id, valor: media.get(c.id)}));
      if (!novos.length) return U.toast('Sem sugestões: não há gastos nos 3 meses anteriores (ou todas as categorias já têm limite)');
      try { await Banco.salvar(novos); U.toast(`${novos.length} limites sugeridos pela média`, () => Banco.apagar(novos.map(n => n.id))); }
      catch (e) { U.toast('Erro: ' + e.message); }
      App.desenhar();
    };
  }
};
}
