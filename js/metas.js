// Aba Metas: cofrinhos com nome (metas) e onde o dinheiro está guardado (investimentos).
// Meta: {nome, icone, alvo, prazo, movs: [{data, valor}]}  (valor negativo = tirei)
// Investimento: {nome, classe, onde, meta, movs: [{data, tipo: 'aplicar'|'resgatar'|'saldo', valor, lanc}]}
//   "saldo" é o valor que o banco mostra hoje: a diferença para o que foi aplicado é o rendimento.
// Um investimento pode estar ligado a uma meta: o saldo dele conta para a meta.
{
const ICONES = ['🎯', '✈️', '🏠', '🚗', '🎮', '💍', '🎓', '🛟', '🏖️', '💻', '👶', '🐷'];
const CLASSES = ['Poupança', 'CDB / LCI / LCA', 'Tesouro Direto', 'Fundos', 'Ações / FIIs', 'Previdência', 'Cripto', 'Outro'];
const ordemData = (a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0;

Telas.metas = {
  desenhar(main) {
    const metas = Banco.de('meta').sort((a, b) => (a.concluida - b.concluida) || a.nome.localeCompare(b.nome));
    const invs = Banco.de('invest').sort((a, b) => a.nome.localeCompare(b.nome));
    let tAplic = 0, tSaldo = 0, tRend = 0;
    const linhasInv = invs.map(i => {
      const x = Calc.invest(i); tAplic += x.aplicado; tSaldo += x.saldo; tRend += x.rendeu;
      const meta = i.meta ? Banco.pegar(i.meta) : null;
      return `<tr>
        <td><b>${esc(i.nome)}</b><br><span class="mut" style="font-size:12px">${esc(i.classe || '')}${i.onde ? ' · ' + esc(i.onde) : ''}${meta ? ' · ' + (meta.icone || '🎯') + ' ' + esc(meta.nome) : ''}</span></td>
        <td class="n">${U.dinheiro(x.aplicado)}</td>
        <td class="n"><b>${U.dinheiro(x.saldo)}</b></td>
        <td class="n ${x.rendeu >= 0 ? 'entra' : 'sai'}">${x.rendeu >= 0 ? '+' : ''}${U.dinheiro(x.rendeu)}<br><span style="font-size:12px">${x.aplicado > 0 ? (x.pct * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%' : ''}</span></td>
        <td class="mut" style="font-size:12px">${x.ultimo ? U.dataBR(x.ultimo) : 'nunca'}</td>
        <td><span class="acoes" style="justify-content:flex-end;flex-wrap:nowrap">
          <button class="bt peq" data-inv-mov="${i.id}|aplicar" title="Aplicar">＋</button>
          <button class="bt peq" data-inv-mov="${i.id}|resgatar" title="Resgatar">−</button>
          <button class="bt peq" data-inv-mov="${i.id}|saldo" title="Atualizar o saldo com o que o banco mostra">↻ Saldo</button>
          <button class="bt peq" data-inv-ed="${i.id}" title="Editar e histórico">✏️</button></span></td></tr>`;
    }).join('');

    main.innerHTML = `
      <h2 class="tit">Metas <button class="bt" id="m-nova">＋ Nova meta</button></h2>
      ${metas.length ? `<div class="metas">${metas.map(m => {
        const x = Calc.meta(m);
        return `<article class="caixa meta-c"${m.concluida ? ' style="opacity:.6"' : ''}>
          <h3><span><span class="ic">${m.icone || '🎯'}</span> ${esc(m.nome)}</span>${m.concluida ? '<span class="pill ok">✓ concluída</span>' : x.pct >= 1 ? '<span class="pill ok">✓ alcançada!</span>' : ''}</h3>
          <div class="big n">${U.dinheiro(x.tem)}</div>
          <div class="mut" style="font-size:14px">de ${U.dinheiro(m.alvo)}${m.prazo ? ' até ' + U.dataBR(m.prazo) : ''}</div>
          <div class="prog"><i style="width:${(x.pct * 100).toFixed(1)}%"></i></div>
          <div class="mut" style="font-size:13px">${Math.round(x.pct * 100)}%${x.falta > 0 ? ` · faltam ${U.dinheiro(x.falta)}` : ''}${x.porMes ? ` · guarde <b style="color:var(--ink)">${U.dinheiro(x.porMes)}/mês</b> (${x.meses} ${x.meses === 1 ? 'mês' : 'meses'})` : ''}${x.invest ? `<br>${U.dinheiro(x.invest)} em investimentos ligados` : ''}</div>
          <div class="acoes" style="margin-top:10px">
            <button class="bt peq forte" data-meta-mov="${m.id}|1">＋ Guardar</button>
            <button class="bt peq" data-meta-mov="${m.id}|-1">− Tirar</button>
            <button class="bt peq" data-meta-ed="${m.id}">✏️ Editar</button>
          </div></article>`;
      }).join('')}</div>` : '<div class="caixa vazio">Uma meta é um cofrinho com nome: "Viagem, R$ 5.000 até julho".<br>O app diz quanto guardar por mês para chegar lá.</div>'}

      <h2 class="tit" style="margin-top:28px">Investimentos <button class="bt" id="i-novo">＋ Novo investimento</button></h2>
      ${invs.length ? `<div class="kpis">
          <div class="kpi"><small>Aplicado</small><b class="n">${U.dinheiro(tAplic)}</b><span>o que saiu do seu bolso</span></div>
          <div class="kpi"><small>Saldo hoje</small><b class="n">${U.dinheiro(tSaldo)}</b><span>o que o banco mostra</span></div>
          <div class="kpi sobra"><small>Rendeu</small><b class="n">${U.dinheiro(tRend)}</b><span>${tAplic > 0 ? (tRend / tAplic * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '% sobre o aplicado' : '&nbsp;'}</span></div>
        </div>
        <div class="caixa rolar" style="margin-top:12px"><table class="tabela">
          <thead><tr><th>Investimento</th><th>Aplicado</th><th>Saldo</th><th>Rendeu</th><th>Saldo de</th><th></th></tr></thead>
          <tbody>${linhasInv}</tbody></table></div>
        <p class="mut" style="font-size:13px">Use <b>↻ Saldo</b> de vez em quando, copiando o valor que o banco mostra: é assim que o app descobre quanto rendeu.</p>`
      : '<div class="caixa vazio">Anote onde seu dinheiro está guardado (poupança, CDB, Tesouro…) e acompanhe quanto rende.</div>'}
      ${window.Carteira ? Carteira.html() : ''}`;
    window.Carteira?.ligar(main);

    $('m-nova').onclick = () => formMeta();
    $('i-novo').onclick = () => formInvest();
    main.querySelectorAll('[data-meta-ed]').forEach(b => b.onclick = () => formMeta(Banco.pegar(b.dataset.metaEd)));
    main.querySelectorAll('[data-meta-mov]').forEach(b => b.onclick = () => { const [id, s] = b.dataset.metaMov.split('|'); movMeta(Banco.pegar(id), +s); });
    main.querySelectorAll('[data-inv-ed]').forEach(b => b.onclick = () => formInvest(Banco.pegar(b.dataset.invEd)));
    main.querySelectorAll('[data-inv-mov]').forEach(b => b.onclick = () => { const [id, t] = b.dataset.invMov.split('|'); movInvest(Banco.pegar(id), t); });
  }
};

function formMeta(m) {
  const x = m || {icone: '🎯'};
  Dlg.abrir({
    titulo: m ? 'Editar meta' : 'Nova meta',
    corpo: `<div class="campos">
      <label class="largo">Nome<input id="m-nome" value="${esc(x.nome || '')}" placeholder="Ex.: Viagem para a praia" autofocus></label>
      <label>Ícone<select id="m-icone">${ICONES.map(i => `<option${i === x.icone ? ' selected' : ''}>${i}</option>`).join('')}</select></label>
      <label>Quanto quero juntar<input id="m-alvo" class="n" inputmode="decimal" value="${x.alvo ? U.numero(x.alvo) : ''}"></label>
      <label>Até quando<input id="m-prazo" type="date" value="${x.prazo || ''}"><span class="dica-c">opcional</span></label>
      ${m ? '' : '<label>Já tenho guardado<input id="m-ja" class="n" inputmode="decimal" placeholder="0,00"></label>'}
      ${m ? `<label class="check largo"><input type="checkbox" id="m-ok"${x.concluida ? ' checked' : ''}> Meta concluída (fica apagadinha no fim da lista)</label>` : ''}
      ${m?.movs?.length ? `<div class="largo"><b style="font-size:13px">Histórico</b>${historico(m.movs.map((v, i) => ({...v, i})).sort(ordemData).reverse(), v => `${v.valor >= 0 ? 'Guardei' : 'Tirei'} ${U.dinheiro(Math.abs(v.valor))}`)}</div>` : ''}
    </div>`,
    aoAbrir: c => ligarHistorico(c, m, 'meta'),
    salvar: async () => {
      const nome = Dlg.v('m-nome');
      if (!nome) throw new Error('Escreva o nome da meta');
      const alvo = Dlg.dinheiro('m-alvo', 'quanto quer juntar');
      const novo = {...x, id: x.id || U.novoId('m'), tipo: 'meta', nome, icone: Dlg.v('m-icone'), alvo, prazo: Dlg.v('m-prazo'), movs: x.movs || []};
      if (m) novo.concluida = Dlg.v('m-ok');
      else if (Dlg.v('m-ja')) novo.movs = [{data: U.hoje(), valor: Dlg.dinheiro('m-ja', 'quanto já tem', true)}];
      const antes = U.copia(m);
      await Banco.salvar(novo);
      U.toast(m ? 'Meta salva' : 'Meta criada', () => antes ? Banco.salvar(antes) : Banco.apagar(novo.id));
    },
    apagar: m ? async () => {
      const c = U.copia(m), ligados = Banco.de('invest').filter(i => i.meta === m.id).map(U.copia);
      await Banco.salvar(ligados.map(i => ({...i, meta: ''})));
      await Banco.apagar(m.id);
      U.toast('Meta apagada', () => Banco.salvar([c, ...ligados]));
    } : null
  });
}

function movMeta(m, sinal) {
  Dlg.abrir({
    titulo: `${sinal > 0 ? 'Guardar em' : 'Tirar de'} ${m.icone || ''} ${m.nome}`,
    corpo: `<div class="campos">
      <label>Valor<input id="mm-valor" class="valor-grande n" inputmode="decimal" placeholder="0,00" autofocus></label>
      <label>Data<input id="mm-data" type="date" value="${U.hoje()}"></label>
      <p class="largo mut" style="margin:0;font-size:13px">Isto só anota o dinheiro separado para a meta. Se ele estiver num investimento, ligue o investimento à meta (o saldo dele já conta).</p></div>`,
    textoSalvar: sinal > 0 ? 'Guardar' : 'Tirar',
    salvar: async () => {
      const valor = Dlg.dinheiro('mm-valor');
      const antes = U.copia(m);
      await Banco.salvar({...m, movs: [...(m.movs || []), {data: Dlg.v('mm-data') || U.hoje(), valor: sinal * valor}]});
      U.toast(sinal > 0 ? `Guardou ${U.dinheiro(valor)}` : `Tirou ${U.dinheiro(valor)}`, () => Banco.salvar(antes));
    }
  });
}

function formInvest(i) {
  const x = i || {classe: CLASSES[0]};
  const metas = Banco.de('meta');
  Dlg.abrir({
    titulo: i ? 'Editar investimento' : 'Novo investimento',
    corpo: `<div class="campos">
      <label class="largo">Nome<input id="i-nome" value="${esc(x.nome || '')}" placeholder="Ex.: CDB Inter 110% CDI, Reserva de emergência" autofocus></label>
      <label>Tipo<select id="i-classe">${CLASSES.map(c => `<option${c === x.classe ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>Onde está<input id="i-onde" value="${esc(x.onde || '')}" placeholder="Banco ou corretora"></label>
      <label class="largo">Conta para a meta<select id="i-meta"><option value="">— nenhuma —</option>${metas.map(m => `<option value="${m.id}"${m.id === x.meta ? ' selected' : ''}>${m.icone || '🎯'} ${esc(m.nome)}</option>`).join('')}</select></label>
      ${i ? '' : `<label>Quanto já tem aplicado<input id="i-valor" class="n" inputmode="decimal" placeholder="0,00"></label>
        <label>Saldo de hoje no banco<input id="i-saldo" class="n" inputmode="decimal" placeholder="igual ao aplicado"><span class="dica-c">Se já rendeu, escreva o valor de hoje</span></label>`}
      ${i?.movs?.length ? `<div class="largo"><b style="font-size:13px">Histórico</b>${historico(i.movs.map((v, n) => ({...v, i: n})).sort(ordemData).reverse(), v => ({aplicar: 'Apliquei', resgatar: 'Resgatei', saldo: 'Saldo no banco'})[v.tipo] + ' ' + U.dinheiro(v.valor))}</div>` : ''}
    </div>`,
    aoAbrir: c => ligarHistorico(c, i, 'invest'),
    salvar: async () => {
      const nome = Dlg.v('i-nome');
      if (!nome) throw new Error('Escreva o nome');
      const novo = {...x, id: x.id || U.novoId('i'), tipo: 'invest', nome, classe: Dlg.v('i-classe'), onde: Dlg.v('i-onde'), meta: Dlg.v('i-meta'), movs: x.movs || []};
      if (!i) {
        const ap = Dlg.v('i-valor') ? Dlg.dinheiro('i-valor', 'o valor aplicado', true) : 0;
        const sd = Dlg.v('i-saldo') ? Dlg.dinheiro('i-saldo', 'o saldo', true) : ap;
        if (ap) novo.movs.push({data: U.hoje(), tipo: 'aplicar', valor: ap});
        if (sd !== ap) novo.movs.push({data: U.hoje(), tipo: 'saldo', valor: sd});
      }
      const antes = U.copia(i);
      await Banco.salvar(novo);
      U.toast(i ? 'Investimento salvo' : 'Investimento cadastrado', () => antes ? Banco.salvar(antes) : Banco.apagar(novo.id));
    },
    apagar: i ? async () => {
      const c = U.copia(i), lancs = Calc.lancs().filter(l => l.invest === i.id).map(U.copia);
      await Banco.apagar([i.id, ...lancs.map(l => l.id)]);
      U.toast('Investimento apagado', () => Banco.salvar([c, ...lancs]));
    } : null
  });
}

// Aplicar, resgatar ou anotar o saldo. Aplicar/resgatar pode mexer numa conta:
// cria uma transferência (não é gasto nem receita, o dinheiro só muda de lugar).
function movInvest(i, tipo) {
  const contas = Calc.contas();
  const tit = {aplicar: 'Aplicar em', resgatar: 'Resgatar de', saldo: 'Atualizar saldo de'}[tipo];
  const x = Calc.invest(i);
  Dlg.abrir({
    titulo: `${tit} ${i.nome}`,
    corpo: `<div class="campos">
      <label>${tipo === 'saldo' ? 'Saldo que o banco mostra' : 'Valor'}<input id="iv-valor" class="valor-grande n" inputmode="decimal" placeholder="${tipo === 'saldo' ? U.numero(x.saldo) : '0,00'}" autofocus></label>
      <label>Data<input id="iv-data" type="date" value="${U.hoje()}"></label>
      ${tipo !== 'saldo' ? `<label class="largo">${tipo === 'aplicar' ? 'O dinheiro saiu da conta' : 'O dinheiro entrou na conta'}<select id="iv-conta"><option value="">— nenhuma (só anotar) —</option>${contas.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>` : `<p class="largo mut" style="margin:0;font-size:13px">Hoje o app calcula ${U.dinheiro(x.saldo)}. A diferença para o que você escrever vira rendimento.</p>`}
    </div>`,
    textoSalvar: {aplicar: 'Aplicar', resgatar: 'Resgatar', saldo: 'Atualizar'}[tipo],
    salvar: async () => {
      const valor = Dlg.dinheiro('iv-valor', 'o valor', tipo === 'saldo');
      const data = Dlg.v('iv-data') || U.hoje();
      const mov = {data, tipo, valor}, gravar = [];
      const conta = tipo !== 'saldo' ? Dlg.v('iv-conta') : '';
      if (conta) {
        const l = {id: U.novoId('l'), tipo: 'lanc', natureza: 'transf', data, valor, invest: i.id, desc: `${tipo === 'aplicar' ? 'Aplicação' : 'Resgate'}: ${i.nome}`};
        if (tipo === 'aplicar') l.conta = conta; else l.destino = conta;
        mov.lanc = l.id; gravar.push(l);
      }
      const antes = U.copia(i);
      gravar.push({...i, movs: [...(i.movs || []), mov]});
      await Banco.salvar(gravar);
      U.toast({aplicar: 'Aplicação anotada', resgatar: 'Resgate anotado', saldo: 'Saldo atualizado'}[tipo], async () => { await Banco.salvar(antes); if (mov.lanc) await Banco.apagar(mov.lanc); });
    }
  });
}

// Lista do histórico com ✕ para apagar uma linha
function historico(lista, texto) {
  return `<div style="max-height:180px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin-top:4px">${lista.map(v =>
    `<div class="item" style="padding:6px 10px"><div class="s" style="color:var(--ink)">${U.dataBR(v.data)} · ${texto(v)}${v.lanc ? ' <span title="Mexeu numa conta">🔁</span>' : ''}</div><button type="button" class="bt peq" data-hist="${v.i}" aria-label="Apagar esta linha">✕</button></div>`).join('')}</div>`;
}
function ligarHistorico(corpo, item, tipo) {
  if (!item) return;
  corpo.querySelectorAll('[data-hist]').forEach(b => b.onclick = async () => {
    const atual = Banco.pegar(item.id), n = +b.dataset.hist, mov = atual.movs[n];
    const antes = U.copia(atual), lanc = mov.lanc ? U.copia(Banco.pegar(mov.lanc)) : null;
    try {
      await Banco.salvar({...atual, movs: atual.movs.filter((_, k) => k !== n)});
      if (lanc) await Banco.apagar(lanc.id);
      Dlg.fechar(); App.desenhar();
      U.toast('Linha apagada do histórico', () => Banco.salvar([antes, lanc].filter(Boolean)));
    } catch (e) { U.toast('Erro: ' + e.message); }
  });
}
}
