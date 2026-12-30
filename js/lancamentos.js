// Aba Lançamentos: a lista do mês e o formulário de novo/editar lançamento.
// Um lançamento pode ser despesa, receita ou transferência entre contas.
// Na hora de criar dá para parcelar (cria uma parcela por mês) ou marcar "repete todo mês".
{
const L = window.Lancamentos = {};

// ---------- Uma linha da lista (usada aqui e no Início) ----------
// contaId: conta escolhida no filtro (o sinal da transferência é pelo lado dela)
// Linha do modo Tabela: data | descrição | categoria | conta | detalhes | valor | botão (colunas alinhadas)
function linhaTabela({attrs, data, ic, desc, cat, onde, info, valor, cls, botao, cor, obs = ''}) {
  return `<div class="lanc tab" role="button" tabindex="0" ${attrs}${cor ? ` style="--cor:${cor}"` : ''}>
    <span class="t-dt n">${U.dataCurta(data)}</span>
    <span class="t-desc"><span aria-hidden="true">${ic}</span> ${desc}</span>
    <span class="t-cat">${cat}</span>
    <span class="t-onde">${onde}</span>
    <span class="t-info">${info}</span>
    <span class="t-v n ${cls}">${valor}</span>
    <span class="t-bt">${botao || ''}</span>
    <span class="t-obs" title="${esc(obs)}">${esc(obs)}</span>
  </div>`;
}
// Títulos das colunas (só aparecem no modo Tabela)
// Títulos das colunas (só no modo Tabela): tocar ordena; o 📝 abre e fecha a coluna de observações
L.ordem = () => { const [campo, dir] = (U.pref('tab-ordem') || 'data:').split(':'); return {campo: campo || 'data', dir: dir || (U.pref('ordem') === 'asc' ? 'asc' : 'desc')}; };
L.cabecalho = (ordenar = true) => {
  if (App.modo() !== '2') return '';
  const o = L.ordem(), obs = U.pref('tab-obs') === '1';
  const t = (campo, txt, cls = '') => `<span class="${cls}">${ordenar ? `<button type="button" class="ord-bt${o.campo === campo ? ' ativo' : ''}" data-ordenar="${campo}" title="Ordenar por ${txt.toLowerCase()}">${txt}${o.campo === campo ? (o.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>` : txt}</span>`;
  const botaoObs = `<button type="button" class="obs-bt" data-obs title="${obs ? 'Esconder' : 'Mostrar'} a coluna de observações">📝 ${obs ? 'Observação ◂' : '▸'}</button>`;
  return `<div class="lanc-cab">${t('data', 'Data')}${t('desc', 'Descrição')}${t('cat', 'Categoria', 't-cat')}${t('conta', 'Conta', 't-onde')}<span class="t-info"></span>${t('valor', 'Valor', 't-v')}
    <span class="t-bt">${obs ? '' : botaoObs}</span>${obs ? `<span class="t-obs">${botaoObs}</span>` : ''}</div>`;
};
// Liga os cliques do cabeçalho (ordenar e observações) dentro de um pedaço da tela
L.ligarCabecalho = onde => {
  onde.querySelectorAll('[data-ordenar]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const o = L.ordem(), campo = b.dataset.ordenar;
    const dir = o.campo === campo ? (o.dir === 'asc' ? 'desc' : 'asc') : (campo === 'data' || campo === 'valor' ? 'desc' : 'asc');
    U.pref('tab-ordem', `${campo}:${dir}`);
    if (campo === 'data') U.pref('ordem', dir);
    App.desenhar();
  });
  onde.querySelectorAll('[data-obs]').forEach(b => b.onclick = e => { e.stopPropagation(); U.pref('tab-obs', U.pref('tab-obs') === '1' ? '0' : '1'); App.aplicarCompacto(); App.desenhar(); });
};

L.linha = function (l, contaId) {
  const hoje = U.hoje(), tabela = App.modo() === '2';
  if (l._fatura && tabela) {
    const k = l._fatura.cartao, atrasada = l.data < hoje, alvo = `data-fatpagar="${k.id}|${l._fatura.fat}"`;
    return linhaTabela({attrs: alvo, data: l.data, ic: '💳', desc: `Fatura ${esc(k.nome)} · ${U.nomeMes(l._fatura.fat, 'ano')}`, cat: 'Fatura do cartão',
      onde: esc(Banco.pegar(k.contaPag)?.nome || ''), info: atrasada ? '<span class="pill atraso">⚠ atrasada</span>' : '<span class="pill">a pagar</span>',
      valor: '−' + U.dinheiro(l.valor), cls: 'sai', botao: `<button type="button" class="bt peq ok-bt" ${alvo}>✓ Paguei</button>`, cor: Calc.corDe(k)});
  }
  if (l._fatura) {
    // Pré-cadastro: pagamento da fatura que ainda falta, no dia do vencimento (não é gravado; some quando pagar)
    const k = l._fatura.cartao, cor = Calc.corDe(k), atrasada = l.data < hoje;
    return `<div class="lanc pendente" role="button" tabindex="0" data-fatpagar="${k.id}|${l._fatura.fat}"${cor ? ` style="--cor:${cor}"` : ''}>
      <span class="ic" aria-hidden="true">💳</span>
      <span><span class="d" style="display:block">Fatura ${esc(k.nome)} · ${U.nomeMes(l._fatura.fat, 'ano')}</span><span class="m"><span class="onde">${esc(Banco.pegar(k.contaPag)?.nome || '')}</span><span aria-hidden="true">·</span>${atrasada ? '<span class="pill atraso">⚠ atrasada</span>' : `<span class="pill">a pagar${l._fatura.situacao === 'aberta' ? ' · fatura aberta' : ''}</span>`}</span></span>
      <span class="v n sai">−${U.dinheiro(l.valor)}<small>${U.dataCurta(l.data)}</small>
        <button type="button" class="bt peq ok-bt" data-fatpagar="${k.id}|${l._fatura.fat}">✓ Paguei</button></span>
    </div>`;
  }
  let ic = '🔁', sinal = '', cls = '';
  if (l.natureza === 'despesa' || l.natureza === 'receita') {
    ic = Calc.cat(l.cat).icone || '❔';
    sinal = l.natureza === 'receita' ? '+' : '−';
    cls = l.natureza === 'receita' ? 'entra' : 'sai';
  } else {
    if (l.natureza === 'fatura') ic = '💳';
    // Transferência e pagamento de fatura: + verde se o dinheiro entrou na conta, − vermelho se saiu.
    // Sem conta escolhida, olha todas: entre duas contas suas o total não muda (fica sem sinal).
    const ids = typeof contaId === 'string' && Banco.pegar(contaId)?.tipo === 'conta' ? [contaId] : Calc.contas(true).map(c => c.id);
    const ef = ids.reduce((t, id) => t + Calc.efeito(l, id, true), 0);
    if (ef > .001) { sinal = '+'; cls = 'entra'; } else if (ef < -.001) { sinal = '−'; cls = 'sai'; }
  }
  const pendente = !l.cartao && !l.pago && (l.natureza === 'despesa' || l.natureza === 'receita');
  const extras = [];
  if (l.natureza === 'despesa' || l.natureza === 'receita') extras.push(esc(Calc.cat(l.cat).nome));
  extras.push(`<span class="onde">${esc(Calc.onde(l))}</span>`);
  const pd = l.parc || (l.cartao && Faturas.parcela(l.desc));   // parcela escrita na descrição do banco ("Panini - 1/8")
  if (pd) extras.push(`parcela ${pd.n}/${pd.de}`);
  if (l.prevista) extras.push('<span class="pill" title="Parcela que ainda vai vir (calculada pela última fatura). Some quando a fatura do banco chegar">📅 prevista</span>');
  if (l.rec) extras.push('<span title="Repete todo mês">🔁 todo mês</span>');
  if (l.cartao && l.fatura && l.fatura !== U.mesDe(l.data)) extras.push(`fatura ${U.nomeMes(l.fatura, 'ano')}`);
  if (pendente) extras.push(l.data < hoje ? `<span class="pill atraso">⚠ atrasada</span>` : `<span class="pill">${l.natureza === 'receita' ? 'a receber' : 'a pagar'}</span>`);
  const cor = Calc.corLanc(l);
  if (tabela) {
    const info = [];
    if (pd) info.push(`${pd.n}/${pd.de}`);
    if (l.prevista) info.push('<span class="pill">📅 prevista</span>');
    if (l.rec) info.push('<span title="Repete todo mês">🔁</span>');
    if (l.cartao && l.fatura && l.fatura !== U.mesDe(l.data)) info.push(`fatura ${U.nomeMes(l.fatura, 'ano')}`);
    if (pendente) info.push(l.data < hoje ? '<span class="pill atraso">⚠ atrasada</span>' : `<span class="pill">${l.natureza === 'receita' ? 'a receber' : 'a pagar'}</span>`);
    return linhaTabela({attrs: `data-id="${esc(l.id)}"`, data: l.data, ic, desc: esc(Regras.titulo(l)),
      cat: l.natureza === 'despesa' || l.natureza === 'receita' ? esc(Calc.cat(l.cat).nome) : l.natureza === 'fatura' ? 'Pagamento de fatura' : 'Transferência',
      onde: esc(Calc.onde(l)), info: info.join(' '), valor: sinal + U.dinheiro(l.valor), cls, obs: l.obs || '',
      botao: pendente ? `<button type="button" class="bt peq ok-bt" data-pagar="${esc(l.id)}">${l.natureza === 'receita' ? '✓ Recebi' : '✓ Paguei'}</button>` : '', cor});
  }
  return `<div class="lanc${pendente ? ' pendente' : ''}" role="button" tabindex="0" data-id="${esc(l.id)}"${cor ? ` style="--cor:${cor}"` : ''}>
    <span class="ic" aria-hidden="true">${ic}</span>
    <span><span class="d" style="display:block">${esc(Regras.titulo(l))}</span><span class="m">${extras.join('<span aria-hidden="true">·</span>')}</span></span>
    <span class="v n ${cls}">${sinal}${U.dinheiro(l.valor)}<small>${U.dataCurta(l.data)}</small>
      ${pendente ? `<button type="button" class="bt peq ok-bt" data-pagar="${esc(l.id)}">${l.natureza === 'receita' ? '✓ Recebi' : '✓ Paguei'}</button>` : ''}</span>
  </div>`;
};

// Cliques nas linhas: abre para editar; o botão "Paguei" marca como pago
L.ligarCliques = function (onde) {
  onde.addEventListener('click', e => {
    const pg = e.target.closest('[data-pagar]');
    if (pg) { e.stopPropagation(); return L.marcarPago(Banco.pegar(pg.dataset.pagar)); }
    const fp = e.target.closest('[data-fatpagar]');
    if (fp) { e.stopPropagation(); const [k, f] = fp.dataset.fatpagar.split('|'); return Cartoes.pagar(Banco.pegar(k), f); }
    const lin = e.target.closest('.lanc[data-id]');
    if (lin) L.abrir(Banco.pegar(lin.dataset.id));
  });
  onde.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.lanc[data-id]')) { e.preventDefault(); L.abrir(Banco.pegar(e.target.dataset.id)); }
  });
};

L.marcarPago = async function (l) {
  if (!l) return;
  const antes = U.copia(l);
  try {
    await Banco.salvar({...l, pago: !l.pago});
    U.toast(l.pago ? 'Voltou para "a pagar"' : (l.natureza === 'receita' ? 'Marcado como recebido' : 'Marcado como pago'), () => Banco.salvar(antes));
  } catch (e) { U.toast('Erro: ' + e.message); }
  App.desenhar();
};

// ---------- A aba ----------
Telas.lancamentos = {
  usaMes: true,
  desenhar(main) {
    // Abriu direto aqui: usa a conta escolhida no Início
    if (!('onde' in App.filtro)) { const c = U.pref('inicio-conta'); App.filtro = {...App.filtro, onde: Banco.pegar(c)?.tipo === 'conta' ? c : ''}; }
    const f = App.filtro, busca = U.simples(f.busca);
    let lista = Calc.lancs();
    const mesDo = l => l.natureza === 'transf' || l.natureza === 'fatura' ? U.mesDe(l.data) : Calc.mesRef(l);
    // Período vindo dos Relatórios (vários meses); com busca, procura em todos os meses; senão, só no mês escolhido
    // Período (vindo dos Relatórios) vale também junto com a busca
    const periodo = !!(f.de && f.ate);
    if (periodo) lista = lista.filter(l => mesDo(l) >= f.de && mesDo(l) <= f.ate);
    else if (!busca) lista = lista.filter(l => mesDo(l) === App.mes);
    if (busca) lista = lista.filter(l => U.simples(`${l.desc} ${l.nome || ''} ${Calc.cat(l.cat).nome} ${Calc.onde(l)} ${l.obs || ''} ${U.numero(l.valor)}`).includes(busca));
    if (f.natureza) lista = lista.filter(l => l.natureza === f.natureza || (f.natureza === 'transf' && l.natureza === 'fatura'));
    if (f.cat === '*sem') lista = lista.filter(l => (l.natureza === 'despesa' || l.natureza === 'receita') && Banco.pegar(l.cat)?.tipo !== 'categoria');
    else if (f.cat) lista = lista.filter(l => l.cat === f.cat);
    if (f.onde) lista = lista.filter(l => l.conta === f.onde || l.cartao === f.onde || l.destino === f.onde);
    if (f.pendentes) lista = lista.filter(l => !l.cartao && !l.pago && (l.natureza === 'despesa' || l.natureza === 'receita'));
    // Pagamento das faturas que vencem neste mês e ainda faltam pagar (pré-cadastro, no dia do vencimento)
    if (!busca && !periodo && !f.cat && (!f.natureza || f.natureza === 'transf')) {
      const fim = U.diaDoMes(App.mes, 31);
      for (const x of Calc.faturasAPagar(fim)) {
        if (x.vence < `${App.mes}-01`) continue;
        if (f.onde && f.onde !== x.cartao.id && f.onde !== x.cartao.contaPag) continue;
        lista.push({id: `fatpag-${x.cartao.id}-${x.fat}`, _fatura: x, data: x.vence, valor: x.falta});
      }
    }
    // Ordem por data: mais recentes primeiro (padrão) ou mais antigos primeiro, como na planilha
    const antigos = U.pref('ordem') === 'asc';
    lista.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : a.id < b.id ? 1 : -1) * (antigos ? -1 : 1));
    // Modo Tabela: ordem pela coluna escolhida (tocando no título)
    const ord = L.ordem(), porColuna = App.modo() === '2' && ord.campo !== 'data';
    if (porColuna) {
      // Mesmo sinal que aparece na linha: transferência é + quando entra na conta e − quando sai
      const idsSinal = typeof f.onde === 'string' && Banco.pegar(f.onde)?.tipo === 'conta' ? [f.onde] : Calc.contas(true).map(c => c.id);
      const sinal = l => l._fatura || l.natureza === 'despesa' ? -1 : l.natureza === 'receita' ? 1
        : Math.sign(Math.round(idsSinal.reduce((t, id) => t + Calc.efeito(l, id, true), 0) * 100));
      const chave = {desc: l => U.simples(l._fatura ? 'fatura ' + l._fatura.cartao.nome : Regras.titulo(l)),
        cat: l => U.simples(l._fatura ? 'fatura' : l.natureza === 'despesa' || l.natureza === 'receita' ? Calc.cat(l.cat).nome : l.natureza),
        conta: l => U.simples(l._fatura ? Banco.pegar(l._fatura.cartao.contaPag)?.nome || '' : Calc.onde(l)),
        valor: l => sinal(l) * l.valor}[ord.campo] || (l => l.data);
      const m = ord.dir === 'asc' ? 1 : -1;
      lista.sort((a, b) => { const x = chave(a), y = chave(b); return (x < y ? -1 : x > y ? 1 : a.data < b.data ? -1 : 1) * m; });
    }
    // Destaque: as linhas de hoje ou, sem lançamento hoje, as do dia mais perto de hoje
    let diaDestaque = '';
    if (lista.length) {
      const hojeX = U.hoje(), dias = [...new Set(lista.map(l => l.data))];
      diaDestaque = dias.includes(hojeX) ? hojeX : dias.sort((a, b) => Math.abs(U.diasEntre(a, hojeX)) - Math.abs(U.diasEntre(b, hojeX)) || (b > a ? 1 : -1))[0];
      if (Math.abs(U.diasEntre(diaDestaque, hojeX)) > 31) diaDestaque = '';
    }
    const marcar = html => html.replace(/^<div class="lanc/, '<div class="lanc hoje-lin');
    const hoje = U.hoje(), mesAtual = App.mes === U.mesDe(hoje) && !busca && !periodo;
    const varios = busca || periodo;   // lista com vários meses: o dia mostra o mês e o ano
    const tabela = App.modo() === '2';

    // Faixa de cima (fica presa ao rolar): o extrato das contas, como na planilha
    const ondeSel = f.onde ? Banco.pegar(f.onde) : null;
    const cartaoSel = ondeSel?.tipo === 'cartao';
    const ex = cartaoSel ? null : Calc.extrato(App.mes, ondeSel?.id);
    const cor = ondeSel ? Calc.corDe(ondeSel) : '';
    let faixa;
    if (cartaoSel) {
      const fa = Calc.fatura(ondeSel, App.mes);
      faixa = `<div><small>Fatura de ${U.nomeMes(App.mes, 'ano')}</small><b class="n">${U.dinheiro(fa.total)}</b></div>
        <div><small>Pago</small><b class="n">${U.dinheiro(fa.pago)}</b></div>
        <div><small>Falta pagar</small><b class="n sai">${U.dinheiro(fa.falta)}</b></div>
        <div class="final"><small>Vence</small><b class="n">${U.dataBR(fa.vence)}</b></div>`;
    } else {
      // Da esquerda para a direita a conta fecha: saldo inicial + entra − sai = previsto.
      // Se nada aconteceu ainda, mostra direto o que falta (A receber); se já aconteceu uma parte, o que falta vai embaixo.
      const falta = ex.aReceber || ex.aPagar;
      const parte = (feito, resta, nomeFeito, nomeResta, sinal, cls) => { const so = !feito && resta;
        return `<div><small>${so ? nomeResta : nomeFeito}</small><b class="n ${cls}">${sinal}${U.dinheiro(so ? resta : feito)}</b>${feito && resta ? `<span class="n">${nomeResta.toLowerCase()} <b class="${cls}">${sinal}${U.dinheiro(resta)}</b></span>` : ''}</div>`; };
      faixa = `<div><small>Saldo inicial</small><b class="n">${U.dinheiro(ex.inicial)}</b></div>
        ${parte(ex.entrou, ex.aReceber, 'Entrou', 'A receber', '+', 'entra')}${parte(ex.saiu, ex.aPagar, 'Saiu', 'A pagar', '−', 'sai')}
        <div class="final"><small>${falta ? `Previsto para ${U.dataCurta(U.diaDoMes(App.mes, 31))}` : 'Saldo final'}</small><b class="n${ex.previsto < 0 ? ' sai' : ''}">${U.dinheiro(ex.previsto)}</b>${falta && (ex.entrou || ex.saiu) ? `<span class="n">até agora <b>${U.dinheiro(ex.final)}</b></span>` : ''}</div>`;
    }
    const titulo = ondeSel ? `${cartaoSel ? '💳 ' : ''}${esc(ondeSel.nome)} · ${U.nomeMes(App.mes)}` : `Todas as contas · ${U.nomeMes(App.mes)}`;
    const opc = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`;
    const filtrado = f.natureza || f.cat || f.onde || f.pendentes || f.busca || periodo;
    let html = `
      ${App.voltar ? `<button class="bt peq voltar-bt" id="l-voltar">← Voltar para ${esc(App.voltar.nome)}</button>` : ''}
      <h2 class="tit">Lançamentos <span class="acoes">
        <button class="bt" id="l-lote" title="Trocar o nome de vários lançamentos de uma vez">✏️ Renomear em lote</button>
        <button class="bt" id="l-importar">🏦 Importar extratos</button></span></h2>
      <div class="resumo-fixo${varios ? ' apagado' : ''}" style="${cor ? `--cor:${cor}` : ''}" title="${busca ? 'A busca procura em todos os meses; os números são do mês escolhido' : ''}">
        <div class="rf-tit"><span class="ponto"></span>${titulo}</div>
        <div class="rf-num">${faixa}</div>
        ${ex && (ex.antesReceber || ex.antesPagar) ? `<div class="rf-prev">⚠ Conta também o que ficou sem marcar em meses anteriores: ${[ex.antesReceber && `${U.dinheiro(ex.antesReceber)} a receber`, ex.antesPagar && `${U.dinheiro(ex.antesPagar)} a pagar`].filter(Boolean).join(' e ')}</div>` : ''}
      </div>
      <div class="filtros">
        <input type="search" id="l-busca" placeholder="Buscar em todos os meses…" value="${esc(f.busca || '')}" aria-label="Buscar">
        <select id="l-natureza" aria-label="Tipo">${opc('', 'Todos os tipos', f.natureza)}${opc('despesa', 'Despesas', f.natureza)}${opc('receita', 'Receitas', f.natureza)}${opc('transf', 'Transferências', f.natureza)}</select>
        <select id="l-cat" aria-label="Categoria">${opc('', 'Todas as categorias', f.cat)}${Calc.categorias().map(c => opc(c.id, `${c.icone || ''} ${c.nome}`, f.cat)).join('')}${opc('*sem', '❔ Sem categoria', f.cat)}</select>
        <select id="l-onde" aria-label="Conta ou cartão">${opc('', 'Contas e cartões', f.onde)}${Calc.contas(true).map(c => opc(c.id, c.nome, f.onde)).join('')}${Calc.cartoes(true).map(c => opc(c.id, '💳 ' + c.nome, f.onde)).join('')}</select>
        <label class="bt" style="gap:6px"><input type="checkbox" id="l-pend"${f.pendentes ? ' checked' : ''}> Só a pagar</label>
        ${periodo ? `<button class="bt" id="l-periodo" title="Voltar a ver só o mês">📅 ${U.nomeMes(f.de, 'ano')}${f.de !== f.ate ? ' a ' + U.nomeMes(f.ate, 'ano') : ''} ✕</button>` : ''}
        ${filtrado ? '<button class="bt" id="l-limpar">✕ Limpar</button>' : ''}
        <span class="filtros-esp"></span>
        ${mesAtual && lista.length && !porColuna ? '<button class="bt" id="l-hoje" title="Ir até o dia de hoje na lista">📍 Hoje</button>' : ''}
        <button class="bt" id="l-ordem" title="Trocar a ordem das datas">${antigos ? '↑ Mais antigos primeiro' : '↓ Mais recentes primeiro'}</button>
        ${App.botoesModo()}
      </div>`;
    if (!lista.length) html += `<p class="vazio">${filtrado ? 'Nada encontrado com esses filtros.' : 'Nenhum lançamento neste mês. Toque em <b>＋</b> para anotar um gasto.'}</p>`;
    else {
      // Agrupa por dia
      const dias = new Map();
      for (const l of lista) { if (!dias.has(l.data)) dias.set(l.data, []); dias.get(l.data).push(l); }
      html += `<div id="l-lista">`;
      // Modo Tabela: uma lista só, com a data em cada linha (o marcador do dia fica escondido, para o 📍 Hoje achar)
      if (tabela) html += `<div class="lancs">${L.cabecalho()}`;
      if (porColuna) { dias.clear(); for (const l of lista) { const k = l.data + '|' + (dias.size); dias.set(k, [l]); } }
      for (const [k, ls] of dias) {
        const dia = k.slice(0, 10);
        if (tabela) { html += `${porColuna ? '' : `<div class="dia dia-oculta" id="dia-${dia}"></div>`}${ls.map(l => dia === diaDestaque ? marcar(L.linha(l, f.onde)) : L.linha(l, f.onde)).join('')}`; continue; }
        const sem = new Date(dia + 'T12:00').toLocaleDateString('pt-BR', {weekday: 'long', day: 'numeric', month: varios ? 'short' : 'long', year: varios ? 'numeric' : undefined});
        const sd = !varios && ex ? ex.saldoDia.get(dia) : undefined;
        html += `<div class="dia${dia === hoje ? ' hoje' : ''}" id="dia-${dia}"><span>${dia === hoje ? '📍 Hoje · ' : ''}${U.maiuscula(sem)}</span>${sd !== undefined ? `<span class="n${sd < 0 ? ' sai' : ''}">saldo ${U.dinheiro(sd)}</span>` : ''}</div><div class="lancs">${ls.map(l => dia === diaDestaque ? marcar(L.linha(l, f.onde)) : L.linha(l, f.onde)).join('')}</div>`;
      }
      if (tabela) html += '</div>';
      html += `</div><p class="mut" style="font-size:13px;margin-top:14px">${lista.length} lançamento(s). Compras no cartão aparecem no mês da fatura (quando o dinheiro sai de verdade).</p>`;
    }
    main.innerHTML = html;

    const muda = (k, v) => { App.filtro = {...App.filtro, [k]: v}; App.desenhar(); };
    let espera;
    $('l-busca').oninput = e => { clearTimeout(espera); espera = setTimeout(() => { muda('busca', e.target.value); const b = $('l-busca'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); }, 250); };
    $('l-natureza').onchange = e => muda('natureza', e.target.value);
    $('l-cat').onchange = e => muda('cat', e.target.value);
    // Conta escolhida aqui também vale no Início (e o contrário)
    $('l-onde').onchange = e => { const v = e.target.value; if (!v || Banco.pegar(v)?.tipo === 'conta') U.pref('inicio-conta', v); muda('onde', v); };
    $('l-pend').onchange = e => muda('pendentes', e.target.checked);
    if ($('l-limpar')) $('l-limpar').onclick = () => { App.filtro = {onde: ''}; U.pref('inicio-conta', ''); App.desenhar(); };
    $('l-importar').onclick = () => Bancos.abrir();
    $('l-lote').onclick = () => Regras.lote(f.busca || '');
    L.ligarCabecalho(main);
    if ($('l-periodo')) $('l-periodo').onclick = () => { const {de, ate, ...resto} = App.filtro; App.filtro = resto; App.desenhar(); };
    if ($('l-voltar')) $('l-voltar').onclick = () => App.voltarAtras();
    $('l-ordem').onclick = () => { U.pref('ordem', antigos ? 'desc' : 'asc'); App.desenhar(); };
    App.ligarModo(main);
    // Hoje: rola até o dia de hoje (ou o dia com lançamento mais perto, antes de hoje)
    if ($('l-hoje')) $('l-hoje').onclick = () => {
      const dias = [...main.querySelectorAll('.dia[id^="dia-"]')].map(e => e.id.slice(4)).filter(d => d <= hoje).sort();
      const alvo = $('dia-' + (dias[dias.length - 1] || ''))
        || main.querySelector('.dia[id^="dia-"]');
      if (!alvo) return;
      const preso = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--abas-h')) || 0) + (main.querySelector('.resumo-fixo')?.offsetHeight || 0) + 12;
      scrollTo({top: alvo.getBoundingClientRect().top + scrollY - preso, behavior: 'smooth'});
      alvo.classList.remove('piscar'); void alvo.offsetWidth; alvo.classList.add('piscar');
    };
    if ($('l-lista')) L.ligarCliques($('l-lista'));
  }
};

// ---------- O formulário ----------
// l: lançamento para editar (ou nada para um novo). padrao: valores iniciais para um novo
L.abrir = function (l, padrao = {}) {
  if (l?.natureza === 'fatura') return Cartoes.pagar(Banco.pegar(l.cartao), l.fatura, l);
  const novo = !l;
  const contas = Calc.contas(), cartoes = Calc.cartoes();
  if (!contas.length && !cartoes.length) { U.toast('Cadastre uma conta primeiro (em Ajustes)'); return App.irPara('ajustes'); }
  // Valores de partida de um lançamento novo: lembra a última conta/cartão usada
  const ultimo = (() => { try { return localStorage.getItem('financas-ultimo-onde') || ''; } catch { return ''; } })();
  const x = l ? U.copia(l) : {natureza: 'despesa', data: App.mes === U.mesDe(U.hoje()) ? U.hoje() : `${App.mes}-01`, pago: true,
    ...(Banco.pegar(ultimo) && !Banco.pegar(ultimo).arquivada && !Banco.pegar(ultimo).arquivado ? (Banco.pegar(ultimo).tipo === 'cartao' ? {cartao: ultimo} : {conta: ultimo}) : {conta: contas[0]?.id}), ...padrao};
  let natureza = x.natureza, faturaMexida = !novo || !!padrao.fatura;
  const rec = x.rec ? Banco.pegar(x.rec) : null;
  // Veio do banco (importado): a descrição original fica guardada e dá para dar um nome mais legível
  const doBanco = !novo && !!(x.fitid || x.fitids?.length) && (x.natureza === 'despesa' || x.natureza === 'receita');
  const regraAtual = !novo && x.desc ? Regras.achar(x.desc, x.natureza, x) : null;

  const ondeOpts = sel => `<optgroup label="Contas">${Calc.contas(true).filter(c => !c.arquivada || c.id === sel).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</optgroup>`
    + (Calc.cartoes(true).length ? `<optgroup label="Cartões de crédito">${Calc.cartoes(true).filter(c => !c.arquivado || c.id === sel).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>💳 ${esc(c.nome)}</option>`).join('')}</optgroup>` : '');
  // De/Para da transferência: contas e também os investimentos (aplicação e resgate)
  const trOpts = sel => contaOpts(sel, sel ? '' : '— escolha —') + (Banco.de('invest').length ? `<optgroup label="🐷 Investimentos">${Banco.de('invest').sort((a, b) => a.nome.localeCompare(b.nome)).map(i => `<option value="inv:${i.id}"${'inv:' + i.id === sel ? ' selected' : ''}>🐷 ${esc(i.nome)}</option>`).join('')}</optgroup>` : '');
  const contaOpts = (sel, vazio) => (vazio ? `<option value="">${vazio}</option>` : '') + Calc.contas(true).filter(c => !c.arquivada || c.id === sel).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(c.nome)}</option>`).join('');

  Dlg.abrir({
    titulo: novo ? 'Novo lançamento' : 'Editar lançamento',
    corpo: `
      <div style="display:grid;gap:12px">
      <div class="tipo-seg" id="f-tipo" role="group" aria-label="Tipo">
        <button type="button" data-v="despesa">Despesa</button><button type="button" data-v="receita">Receita</button><button type="button" data-v="transf">Transferência</button>
      </div>
      <div class="campos">
        <label class="largo"><span id="f-valor-rot">Valor</span><input id="f-valor" class="valor-grande n" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${x.valor ? U.numero(x.valor) : ''}" autofocus></label>
        ${doBanco ? `<div class="largo so-dr caixa-sub" style="gap:2px"><span class="mut" style="font-size:12px;font-weight:700">🏦 COMO VEIO DO BANCO</span><span style="font-size:14px;word-break:break-word">${esc(x.desc)}</span></div>
        <label class="largo so-dr">Nome (como você quer ver)<input id="f-nome" autocomplete="off" value="${esc(x.nome || '')}" placeholder="${esc(x.desc)}"></label>`
        : `<label class="largo so-dr">Descrição<input id="f-desc" list="f-descs" autocomplete="off" value="${esc(x.desc || '')}" placeholder="Ex.: Mercado Extra, Conta de luz"></label>`}
        <label>Data<input id="f-data" type="date" value="${x.data}"></label>
        <label class="so-dr">Categoria<select id="f-cat"></select></label>
        <label class="so-dr"><span id="f-onde-rot">Pago com</span><select id="f-onde">${ondeOpts(x.cartao || x.conta)}</select></label>
        <label class="so-cartao">Fatura<select id="f-fatura"></select></label>
        <label class="so-tr">De (sai de)<select id="f-de">${trOpts(x.conta || (x.invest && !x.conta ? 'inv:' + x.invest : ''))}</select></label>
        <label class="so-tr">Para (entra em)<select id="f-para">${trOpts(x.destino || (x.invest && x.conta ? 'inv:' + x.invest : ''))}</select></label>
        ${!novo && x.natureza === 'transf' && x.desc ? `<label class="so-tr largo">Nome (como quer ver)<input id="f-tnome" autocomplete="off" value="${esc(x.nome || '')}" placeholder="${esc(x.desc)}"><span class="dica-c">Do banco: ${esc(x.desc)}</span></label>` : ''}
        <p class="so-tr largo mut" style="margin:-4px 0 0;font-size:12px">Aplicação: de uma conta para um 🐷 investimento. Resgate ou vencimento (renda fixa, CDB…): do investimento para a conta.</p>
        <label class="check largo so-conta"><input type="checkbox" id="f-pago"${x.pago !== false ? ' checked' : ''}> <span id="f-pago-rot">Já paguei</span></label>
      </div>
      ${novo ? `<div class="caixa-sub so-dr">
        <div class="campos">
          <label>Parcelas<input id="f-parcelas" type="number" min="1" max="120" inputmode="numeric" value="1"></label>
          <label class="so-parc">Começa na parcela<input id="f-primeira" type="number" min="1" inputmode="numeric" value="1"><span class="dica-c">Para compra antiga: use a data da parcela atual</span></label>
        </div>
        <label class="check"><input type="checkbox" id="f-repete"> 🔁 Repete todo mês (aluguel, salário, assinatura…)</label>
      </div>` : ''}
      ${x.parc ? `<div class="caixa-sub"><b>Parcela ${x.parc.n} de ${x.parc.de}</b>
        <label class="check"><input type="checkbox" id="f-outras" checked> Mudar descrição e categoria nas outras parcelas</label>
        <label class="check"><input type="checkbox" id="f-todas" checked> Ao apagar, apagar todas as parcelas</label></div>` : ''}
      ${rec ? `<div class="caixa-sub"><b>🔁 Repete todo mês, dia ${rec.dia}</b>
        <label class="check"><input type="checkbox" id="f-proximos" checked> Mudar também os próximos meses</label>
        <label class="check"><input type="checkbox" id="f-parar"> Ao apagar, parar de repetir (apaga os meses seguintes que ainda não foram pagos)</label></div>` : ''}
      ${!novo && !rec && !x.parc && (x.natureza === 'despesa' || x.natureza === 'receita') ? `<div class="caixa-sub so-dr">
        <label class="check"><input type="checkbox" id="f-repetir"> 🔁 Repetir nos próximos meses</label>
        <label class="so-repetir">Até<select id="f-ate"><option value="">Sempre (até eu parar)</option>${Array.from({length: 36}, (_, i) => U.somarMes(U.mesDe(x.data), i + 1)).map(m => `<option value="${m}">${U.nomeMes(m)}</option>`).join('')}</select>
          <span class="dica-c">Mês que já tiver um lançamento igual (mesmo nome e conta) é pulado; os que faltam são criados.</span></label>
      </div>` : ''}
      ${!novo && (x.natureza === 'despesa' || x.natureza === 'receita') ? `<div class="caixa-sub so-dr">
        <label class="check"><input type="checkbox" id="f-regra"> 🏷️ Usar ${doBanco ? 'este nome e ' : ''}esta categoria nos parecidos</label>
        <label class="so-regra">Parecidos = descrição do banco que tem<input id="f-chave" autocomplete="off" value="${esc(regraAtual?.chave || Regras.chave(x.desc || ''))}"></label>
        <span class="so-regra mut" id="f-regra-info" style="font-size:13px"></span>
      </div>` : ''}
      <label>Observação<textarea id="f-obs" rows="2">${esc(x.obs || '')}</textarea></label>
      <datalist id="f-descs">${Calc.descricoes().map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      </div>`,
    aoAbrir() {
      const mostrar = () => {
        const onde = Banco.pegar($('f-onde').value), cartao = onde?.tipo === 'cartao';
        const tr = natureza === 'transf';
        document.querySelectorAll('#f-tipo button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === natureza));
        document.querySelectorAll('.so-dr').forEach(e => e.hidden = tr);
        document.querySelectorAll('.so-tr').forEach(e => e.hidden = !tr);
        document.querySelectorAll('.so-cartao').forEach(e => e.hidden = tr || !cartao);
        document.querySelectorAll('.so-conta').forEach(e => e.hidden = tr || cartao);
        const parc = novo && +$('f-parcelas')?.value > 1;
        document.querySelectorAll('.so-parc').forEach(e => e.hidden = !parc);
        $('f-valor-rot').textContent = parc ? 'Valor total da compra' : 'Valor';
        $('f-onde-rot').textContent = natureza === 'receita' ? (cartao ? 'Estorno no cartão' : 'Entrou na conta') : 'Pago com';
        $('f-pago-rot').textContent = natureza === 'receita' ? 'Já recebi' : 'Já paguei';
        if ($('f-repete')) { $('f-repete').disabled = parc; if (parc) $('f-repete').checked = false; }
        if (cartao) preencherFaturas(onde);
      };
      const preencherCats = () => {
        const cats = Calc.categorias(natureza === 'receita' ? 'receita' : 'despesa');
        const sel = cats.some(c => c.id === x.cat) ? x.cat : '';
        $('f-cat').innerHTML = `<option value="">— escolha —</option>` + cats.map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('');
      };
      const preencherFaturas = k => {
        const certa = U.faturaDe($('f-data').value || U.hoje(), k);
        const atual = faturaMexida && $('f-fatura').value ? $('f-fatura').value : (faturaMexida && x.fatura && x.cartao === k.id ? x.fatura : certa);
        const meses = [];
        for (let i = -2; i <= 3; i++) meses.push(U.somarMes(certa, i));
        if (!meses.includes(atual)) meses.push(atual);
        $('f-fatura').innerHTML = meses.sort().map(m => `<option value="${m}"${m === atual ? ' selected' : ''}>${U.nomeMes(m)}${m === certa ? ' (pela data)' : ''} · vence ${U.dataCurta(U.vencimentoFatura(k, m))}</option>`).join('');
      };
      $('f-tipo').onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        natureza = b.dataset.v;
        if (natureza === 'transf' && $('f-de').value && (!$('f-para').value || $('f-para').value === $('f-de').value)) { const outra = Calc.contas().find(c => c.id !== $('f-de').value); if (outra) $('f-para').value = outra.id; }
        preencherCats(); mostrar();
      };
      $('f-onde').onchange = () => { faturaMexida = false; mostrar(); };
      $('f-data').onchange = () => { if (!faturaMexida) mostrar(); };
      $('f-fatura').onchange = () => faturaMexida = true;
      if ($('f-parcelas')) $('f-parcelas').oninput = mostrar;
      if ($('f-repetir')) { const r = () => document.querySelectorAll('.so-repetir').forEach(e => e.hidden = !$('f-repetir').checked); $('f-repetir').onchange = r; r(); }
      // Regra "parecidos": mostra quantos lançamentos têm o texto
      if ($('f-regra')) {
        const info = () => {
          const lig = $('f-regra').checked;
          document.querySelectorAll('.so-regra').forEach(e => e.hidden = !lig);
          if (!lig) return;
          const ch = Regras.norm($('f-chave').value), nat = natureza === 'receita' ? 'receita' : 'despesa';
          const n = ch.length >= 3 ? Calc.lancs().filter(o => Regras.casa({chave: ch, natureza: nat}, o)).length : 0;
          $('f-regra-info').textContent = ch.length < 3 ? 'Escreva pelo menos 3 letras.' : `${n} lançamentos têm esse texto. Os próximos que vierem do banco também.`;
        };
        $('f-regra').onchange = info; $('f-chave').oninput = info; info();
      }
      // Escreveu a descrição: tenta adivinhar a categoria
      if ($('f-desc')) $('f-desc').onchange = () => {
        if ($('f-cat').value) return;
        const c = Calc.adivinharCategoria($('f-desc').value, natureza === 'receita' ? 'receita' : 'despesa');
        if (c) $('f-cat').value = c;
      };
      preencherCats(); mostrar();
    },
    salvar: async () => {
      const valor = Dlg.dinheiro('f-valor');
      const data = Dlg.v('f-data');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Confira a data');
      const obs = Dlg.v('f-obs');
      let base;
      if (natureza === 'transf') {
        const de = Dlg.v('f-de'), para = Dlg.v('f-para');
        if (!de || !para) throw new Error('Escolha de onde sai e para onde vai');
        if (de === para) throw new Error('Escolha lugares diferentes em "De" e "Para"');
        const invDe = de.startsWith('inv:') ? de.slice(4) : '', invPara = para.startsWith('inv:') ? para.slice(4) : '';
        if (invDe && invPara) throw new Error('Um dos dois precisa ser uma conta');
        const inv = invDe || invPara, nomeInv = inv ? Banco.pegar(inv)?.nome : '';
        const descPadrao = inv ? `${invDe ? 'Resgate' : 'Aplicação'}: ${nomeInv}` : 'Transferência';
        base = {natureza, data, valor, conta: invDe ? '' : de, destino: invPara ? '' : para,
          desc: x.natureza === 'transf' && x.desc && (!!x.invest === !!inv) ? x.desc : descPadrao, obs};
        if (inv) base.invest = inv;
        // Nome legível da transferência (ex.: "Vencimento CDB Porquinho" em vez do texto do banco)
        if ($('f-tnome')) { const n = Dlg.v('f-tnome').trim(); base.nome = n && n !== base.desc ? n : ''; }
      } else {
        const onde = Banco.pegar(Dlg.v('f-onde'));
        if (!onde) throw new Error('Escolha a conta ou o cartão');
        const cat = Dlg.v('f-cat');
        if (!cat) { $('f-cat').focus(); throw new Error('Escolha a categoria'); }
        base = {natureza, data, valor, cat, desc: doBanco ? x.desc : (Dlg.v('f-desc') || Calc.cat(cat).nome), obs};
        if (doBanco) { const nome = Dlg.v('f-nome').trim(); base.nome = nome && nome !== x.desc ? nome : ''; }
        if (onde.tipo === 'cartao') { base.cartao = onde.id; base.fatura = Dlg.v('f-fatura') || U.faturaDe(data, onde); }
        else { base.conta = onde.id; base.pago = Dlg.v('f-pago'); }
        try { localStorage.setItem('financas-ultimo-onde', onde.id); } catch {}
      }

      let msg;
      if (novo) {
        const parcelas = Math.max(1, Math.min(120, parseInt(Dlg.v('f-parcelas')) || 1));
        let gravar;
        if (natureza !== 'transf' && parcelas > 1) {
          const primeira = Math.max(1, Math.min(parcelas, parseInt(Dlg.v('f-primeira')) || 1));
          gravar = Calc.parcelar({tipo: 'lanc', ...base}, valor, parcelas, primeira);
          msg = `${gravar.length} parcelas criadas`;
        } else {
          const l = {id: U.novoId('l'), tipo: 'lanc', ...base};
          gravar = [l];
          if (natureza !== 'transf' && Dlg.v('f-repete')) {
            const r = {id: U.novoId('r'), tipo: 'recorrente', natureza, desc: base.desc, valor, cat: base.cat, dia: U.dia(data), inicio: U.mesDe(data), ultimo: U.mesDe(data)};
            if (base.cartao) r.cartao = base.cartao; else r.conta = base.conta;
            l.rec = r.id;
            gravar.push(r);
            msg = 'Salvo. Vai se repetir todo mês';
          }
        }
        await Banco.salvar(gravar);
        // Recorrente nova: já cria o mês que vem
        const extra = Calc.gerarRecorrentes();
        if (extra.lancs.length) await Banco.salvar([...extra.lancs, ...extra.recs]);
        const ids = [...gravar, ...extra.lancs].map(g => g.id);
        U.toast((msg || 'Salvo') + avisoOrcamento(base), () => Banco.apagar(ids));
      } else {
        const antes = [U.copia(l)], depois = [{...x, ...base, id: l.id, tipo: 'lanc'}];
        if (!depois[0].nome) delete depois[0].nome;
        // Repetir a partir deste: cria a conta que se repete; os meses que já têm um igual são pulados
        if (Dlg.v('f-repetir') && natureza !== 'transf') {
          const ate = Dlg.v('f-ate');
          const r = {id: U.novoId('r'), tipo: 'recorrente', natureza, desc: base.desc, valor, cat: base.cat, dia: U.dia(data), inicio: U.mesDe(data), ultimo: U.mesDe(data), pularIguais: true};
          if (base.nome) r.nome = base.nome;
          if (ate) r.fim = ate;
          if (base.cartao) r.cartao = base.cartao; else r.conta = base.conta;
          depois[0].rec = r.id;
          await Banco.salvar([...depois, r]);
          const extra = Calc.gerarRecorrentes();
          if (extra.lancs.length) await Banco.salvar([...extra.lancs, ...extra.recs]);
          const criados = extra.lancs.filter(o => o.rec === r.id);
          U.toast(`Vai se repetir todo mês${ate ? ' até ' + U.nomeMes(ate, 'ano') : ''}${criados.length ? ` (${criados.length} ${criados.length > 1 ? 'meses criados' : 'mês criado'})` : ''}`, async () => {
            await Banco.apagar([r.id, ...extra.lancs.map(o => o.id)]); await Banco.salvar(antes); });
          return;
        }
        // Usar nos parecidos: cria (ou muda) a regra e aplica nos outros lançamentos
        if (Dlg.v('f-regra') && natureza !== 'transf') {
          const chave = Regras.norm(Dlg.v('f-chave'));
          if (chave.length < 3) throw new Error('Escreva pelo menos 3 letras do texto do banco');
          const existe = Banco.de('regra').find(o => o.chave === chave && (o.natureza || 'despesa') === natureza && Regras.mesmaCond(o, regraAtual?.chave === chave ? regraAtual : {}));
          const regra = {...(existe || {id: U.novoId('g'), tipo: 'regra'}), chave, natureza, nome: base.nome || existe?.nome || '', cat: base.cat};   // mantém dias/valores da regra que já existia
          await Banco.salvar(depois);
          await Banco.salvar(regra);
          const m = Regras.mudancas(regra).filter(c => c.antes.id !== l.id);
          if (m.length) await Banco.salvar(m.map(c => c.depois));
          U.toast(`Salvo. Regra aplicada em mais ${m.length} lançamentos`, async () => {
            await Banco.salvar([...antes, ...m.map(c => c.antes)]);
            if (existe) await Banco.salvar(existe); else await Banco.apagar([regra.id]);
          });
          return;
        }
        if (natureza === 'transf' && !depois[0].nome) delete depois[0].nome;
        if (natureza === 'transf') { delete depois[0].cat; delete depois[0].cartao; delete depois[0].fatura; delete depois[0].pago; if (!base.invest) delete depois[0].invest; }
        else { if (base.cartao) { delete depois[0].conta; delete depois[0].pago; } else { delete depois[0].cartao; delete depois[0].fatura; } delete depois[0].destino; }
        if (x.parc && Dlg.v('f-outras')) {
          for (const p of Calc.lancs().filter(o => o.parc?.grupo === x.parc.grupo && o.id !== l.id)) {
            antes.push(U.copia(p)); depois.push({...p, desc: base.desc, cat: base.cat});
          }
        }
        if (rec && Dlg.v('f-proximos')) {
          antes.push(U.copia(rec));
          depois.push({...rec, valor, desc: base.desc, cat: base.cat});
          for (const p of Calc.lancs().filter(o => o.rec === rec.id && o.data > l.data && (o.cartao || !o.pago))) {
            antes.push(U.copia(p)); depois.push({...p, valor, desc: base.desc, cat: base.cat});
          }
        }
        await Banco.salvar(depois);
        U.toast((depois.length > 1 ? `Salvo (${depois.length} lançamentos)` : 'Salvo') + avisoOrcamento(base), () => Banco.salvar(antes));
      }
    },
    apagar: novo ? null : async () => {
      let sai = [l];
      const voltar = [];
      if (x.parc && Dlg.v('f-todas')) sai = Calc.lancs().filter(o => o.parc?.grupo === x.parc.grupo);
      if (rec && Dlg.v('f-parar')) {
        sai = [l, ...Calc.lancs().filter(o => o.rec === rec.id && o.data > l.data && (o.cartao || !o.pago))];
        voltar.push(U.copia(rec));
        await Banco.salvar({...rec, fim: U.somarMes(U.mesDe(l.data), -1)});
      }
      const copias = sai.map(U.copia);
      await Banco.apagar(sai.map(o => o.id));
      U.toast(sai.length > 1 ? `${sai.length} lançamentos apagados` : 'Lançamento apagado', () => Banco.salvar([...copias, ...voltar]));
    }
  });
};

// Depois de salvar uma despesa: avisa se a categoria passou (ou está perto) do orçamento do mês
function avisoOrcamento(l) {
  if (l.natureza !== 'despesa' || !l.cat) return '';
  const o = Calc.orcamento(Calc.mesRef(l)).find(x => x.cat === l.cat);
  if (!o) return '';
  const nome = Calc.cat(l.cat).nome;
  if (o.pct > 1) return `. ⚠️ ${nome} passou do orçamento: ${U.dinheiro(o.gasto)} de ${U.dinheiro(o.limite)}`;
  if (o.pct >= .8) return `. ${nome}: já usou ${Math.round(o.pct * 100)}% do orçamento`;
  return '';
}
}
