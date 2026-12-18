// Carteira na B3: ações, FIIs, renda fixa e Tesouro, lidos das planilhas da Área do Investidor da B3
// (investidor.b3.com.br → Extratos). Fica na aba Metas, embaixo dos investimentos.
//
// Dois tipos de planilha:
//   Movimentação: tudo o que entrou e saiu (compras, vendas, rendimentos, dividendos, JCP, juros…)
//     → cada linha vira um item {tipo: 'b3mov', data, cod, nome, mov, entra, qtd, preco, valor, inst}
//   Posição: o que você tem hoje e quanto vale
//     → cada ativo vira um item {tipo: 'b3pos', chave, cod, nome, classe, qtd, preco, valor, data}
// Importar de novo não duplica: o id de cada linha é tirado do conteúdo dela.
// Isto não mexe nas contas nem nos lançamentos (o extrato do banco continua mostrando o dinheiro indo e voltando).
{
const K = window.Carteira = {};
const CLASSES = ['Ações', 'FIIs', 'BDR', 'ETF', 'Renda fixa', 'Tesouro Direto'];
const ICONE = {'Ações': '📈', 'FIIs': '🏢', 'BDR': '🌎', 'ETF': '🧺', 'Renda fixa': '🏦', 'Tesouro Direto': '🇧🇷'};

// Tipos de movimento (o nome que a B3 usa, já simplificado)
const COMPRA = ['transferencia - liquidacao', 'compra', 'aplicacao'];
const VENDA = ['transferencia - liquidacao', 'venda', 'vencimento/resgate saldo em conta', 'resgate antecipado'];
const PROVENTO = {'rendimento': 'Rendimentos', 'dividendo': 'Dividendos', 'juros sobre capital proprio': 'JCP', 'pagamento de juros': 'Juros', 'amortizacao': 'Amortização'};
const VOLTOU = ['restituicao de capital', 'leilao de fracao', 'resgate'];   // dinheiro que volta sem ser provento
const MAIS_COTAS = ['desdobro', 'bonificacao em ativos'];
const MENOS_COTAS = ['fracao em ativos', 'resgate'];

const s = t => U.simples(String(t ?? ''));
const num = v => typeof v === 'number' ? v : (() => { const x = U.lerValor(String(v ?? '').replace(/^-$/, '')); return isNaN(x) ? 0 : x; })();
// Dois hashes de 32 bits juntos: o id fica igual sempre que a mesma linha é importada de novo
function hash(txt) {
  let a = 5381, b = 52711;
  for (let i = 0; i < txt.length; i++) { const c = txt.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// "CDB - CDB9259OOO9 - BANCO INTER S/A" → CDB (todos os CDBs juntos); "MXRF11 - MAXI RENDA…" → MXRF11
function chave(produto) {
  const p = String(produto || '').split(' - ').map(x => x.trim());
  const cod = p[0] || '';
  const rf = cod.match(/^(CDB|LCI|LCA|LCD|LC|CRI|CRA|LF|LIG|DEB\w*|RDB)\b/i);
  if (rf) return rf[1].toUpperCase();
  return /^tesouro/i.test(cod) ? cod.replace(/\s+/g, ' ') : cod.toUpperCase();
}
function classeDe(cod, nome) {
  if (/^tesouro/i.test(cod)) return 'Tesouro Direto';
  if (/^(CDB|LCI|LCA|LCD|LC|CRI|CRA|LF|LIG|DEB|RDB)/.test(cod) && !/^[A-Z]{4}\d{1,2}$/.test(cod)) return 'Renda fixa';
  const n = s(nome);
  if (/\bfii\b|imob|fiagro|real estate|fdo inv\.? imob/.test(n)) return 'FIIs';
  if (/^[A-Z]{4}3[2-5]$/.test(cod)) return 'BDR';
  if (/\betf\b|indice|index/.test(n) && /^[A-Z]{4}11$/.test(cod)) return 'ETF';
  return 'Ações';
}
// Direitos de subscrição (XPML12, ITSA2…) não são dinheiro: ficam de fora
const ehDireito = mov => /direito|cessao|subscri/.test(mov);

// ---------- Ler as planilhas ----------
// Cada aba vira {nome, linhas: [[...], ...]}; a linha de títulos é a primeira com "Produto"
function abas(wb) {
  return wb.SheetNames.map(n => ({nome: n, linhas: XLSX.utils.sheet_to_json(wb.Sheets[n], {header: 1, raw: true, defval: ''})}));
}
const titulos = linhas => { const i = linhas.findIndex(l => l.some(c => s(c) === 'produto')); return i < 0 ? null : {i, t: linhas[i].map(s)}; };

K.reconhece = wb => abas(wb).some(a => { const t = titulos(a.linhas)?.t || [];
  return (t.includes('entrada/saida') && t.includes('movimentacao')) || (t.includes('quantidade') && t.some(x => x.startsWith('valor atualizado'))); });

function lerMovimentacao(a) {
  const tt = titulos(a.linhas); if (!tt) return [];
  const col = n => tt.t.indexOf(n);
  const [cES, cData, cMov, cProd, cInst, cQtd, cPreco, cValor] = ['entrada/saida', 'data', 'movimentacao', 'produto', 'instituicao', 'quantidade', 'preco unitario', 'valor da operacao'].map(col);
  if (cES < 0 || cMov < 0 || cProd < 0) return [];
  const vistos = {}, itens = [];
  for (const l of a.linhas.slice(tt.i + 1)) {
    const prod = String(l[cProd] || '').trim(), dataTxt = l[cData];
    const data = typeof dataTxt === 'number' ? XLSX.SSF.format('yyyy-mm-dd', dataTxt) : (String(dataTxt).match(/^(\d{2})\/(\d{2})\/(\d{4})/) || []).slice(1).reverse().join('-');
    if (!prod || !data) continue;
    const x = {tipo: 'b3mov', data, cod: chave(prod), nome: prod.split(' - ').slice(1).join(' - ').trim() || prod, mov: String(l[cMov]).trim(),
      entra: /^cred/i.test(String(l[cES])), qtd: num(l[cQtd]), preco: num(l[cPreco]), valor: num(l[cValor]), inst: String(l[cInst] || '').trim()};
    // Linhas idênticas (dois leilões iguais no mesmo dia) ganham um número para não virarem uma só
    const base = [x.data, x.entra, x.mov, prod, x.inst, x.qtd, x.valor].join('|');
    vistos[base] = (vistos[base] || 0) + 1;
    x.id = `b3-${Banco.perfil}-${hash(base + '#' + vistos[base])}`;
    itens.push(x);
  }
  return itens;
}

function lerPosicao(lista, data) {
  const porChave = {};
  for (const a of lista) {
    const tt = titulos(a.linhas); if (!tt || tt.t.includes('entrada/saida')) continue;
    const ach = (...ns) => { for (const n of ns) { const i = tt.t.findIndex(t => t === n || t.startsWith(n)); if (i >= 0) return i; } return -1; };
    const cProd = ach('produto'), cCod = ach('codigo de negociacao'), cQtd = tt.t.indexOf('quantidade');
    const cValor = ach('valor atualizado curva', 'valor atualizado', 'valor liquido', 'valor bruto');
    const cPreco = ach('preco de fechamento', 'preco atualizado curva', 'preco atualizado');
    if (cQtd < 0 || cValor < 0) continue;
    const nAba = s(a.nome);
    const classeAba = /tesouro/.test(nAba) ? 'Tesouro Direto' : /renda fixa/.test(nAba) ? 'Renda fixa' : /fundo/.test(nAba) ? 'FIIs' : /bdr/.test(nAba) ? 'BDR' : /etf/.test(nAba) ? 'ETF' : /acoes|acao/.test(nAba) ? 'Ações' : '';
    for (const l of a.linhas.slice(tt.i + 1)) {
      const prod = String(l[cProd] || '').trim();
      if (!prod || /^total/i.test(prod)) continue;
      const cod = (cCod >= 0 && String(l[cCod]).trim()) ? String(l[cCod]).trim().toUpperCase() : chave(prod);
      const k = classeAba === 'Renda fixa' ? chave(prod) : cod;
      const p = porChave[k] ||= {id: `b3p-${Banco.perfil}-${hash(k)}`, tipo: 'b3pos', chave: k, cod: k, nome: prod.split(' - ').slice(1).join(' - ').trim() || prod,
        classe: classeAba || classeDe(k, prod), qtd: 0, valor: 0, preco: 0, data};
      p.qtd += num(l[cQtd]); p.valor = U.cent(p.valor + num(l[cValor]));
      if (cPreco >= 0 && num(l[cPreco])) p.preco = num(l[cPreco]);
    }
  }
  return Object.values(porChave);
}

// Importa uma ou mais planilhas da B3 (Movimentação e/ou Posição)
K.importar = async function (arquivos) {
  await Importar.carregarXLSX();
  const movs = [], posAbas = [];
  let dataPos = U.hoje(), ignorados = 0;
  for (const f of [].concat(arquivos)) {
    const wb = XLSX.read(await f.arrayBuffer(), {cellDates: false});
    const lista = abas(wb);
    let usou = false;
    for (const a of lista) {
      const t = titulos(a.linhas)?.t || [];
      if (t.includes('entrada/saida')) { movs.push(...lerMovimentacao(a)); usou = true; }
      else if (t.includes('quantidade') && t.some(x => x.startsWith('valor atualizado') || x.startsWith('valor liquido'))) { posAbas.push(a); usou = true; }
    }
    const m = f.name.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m && posAbas.length) dataPos = `${m[1]}-${m[2]}-${m[3]}`;
    if (!usou) ignorados++;
  }
  const pos = lerPosicao(posAbas, dataPos);
  if (!movs.length && !pos.length) throw new Error('não achei Movimentação nem Posição da B3 nestes arquivos');
  const gravar = [], apagar = [], antes = [];
  let novos = 0;
  for (const x of movs) { const e = Banco.pegar(x.id); if (e) antes.push(U.copia(e)); else novos++; gravar.push(x); }
  if (pos.length) {
    // A posição nova substitui a antiga inteira (o que sumiu foi vendido ou venceu)
    const ids = new Set(pos.map(p => p.id));
    for (const p of Banco.de('b3pos')) { antes.push(U.copia(p)); if (!ids.has(p.id)) apagar.push(p.id); }
    gravar.push(...pos);
  }
  await Banco.salvar(gravar);
  if (apagar.length) await Banco.apagar(apagar);
  const partes = [];
  if (movs.length) partes.push(`${novos} movimentos novos${movs.length - novos ? ` (${movs.length - novos} já estavam aqui)` : ''}`);
  if (pos.length) partes.push(`posição de ${U.dataBR(dataPos)} com ${pos.length} ativos`);
  if (ignorados) partes.push(`${ignorados} arquivo(s) sem dados da B3`);
  const novosIds = gravar.filter(x => !antes.some(a => a.id === x.id)).map(x => x.id);
  U.toast('B3: ' + partes.join(', '), async () => { await Banco.apagar(novosIds); await Banco.salvar(antes); });
};

// ---------- As contas ----------
// Junta movimentos e posição por ativo
K.calcular = function () {
  const movs = Banco.de('b3mov').filter(m => !ehDireito(s(m.mov))).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  const pos = Banco.de('b3pos');
  const ativos = {};
  const pegar = (k, nome) => ativos[k] ||= {chave: k, cod: k, nome, classe: classeDe(k, k + ' - ' + nome), qtd: 0, qtdComprada: 0, comprado: 0, vendido: 0, voltou: 0,
    proventos: 0, porTipo: {}, ultimoProv: null, valor: null, preco: 0, temPos: false, movs: [], insts: new Set(),
    custo: 0, qtdCusto: 0, realizado: 0, vendeuSemCusto: false};
  // Preço médio do jeito da Receita: compra soma custo e cotas; venda tira cotas pelo preço médio (o preço médio não muda);
  // desdobro e bonificação só aumentam as cotas. A diferença na venda é o resultado realizado.
  const pm = a => a.qtdCusto > 0 ? a.custo / a.qtdCusto : 0;
  const baixa = (a, q) => { const c = Math.min(q, Math.max(0, a.qtdCusto)) * pm(a); if (q > a.qtdCusto + .001) a.vendeuSemCusto = true;
    a.custo = Math.max(0, a.custo - c); a.qtdCusto = Math.max(0, a.qtdCusto - q); return c; };
  for (const m of movs) {
    const a = pegar(m.cod, m.nome), mv = s(m.mov), v = +m.valor || 0;
    a.movs.push(m); if (m.inst) a.insts.add(m.inst);
    if (PROVENTO[mv]) {
      const tipo = PROVENTO[mv], val = m.entra ? v : -v;
      a.porTipo[tipo] = U.cent((a.porTipo[tipo] || 0) + val); a.proventos = U.cent(a.proventos + val);
      if (m.entra) a.ultimoProv = m;
      continue;
    }
    const rf = a.classe === 'Renda fixa';
    if (m.entra && COMPRA.includes(mv)) { a.comprado += v; if (!rf) { a.qtd += m.qtd; a.qtdComprada += m.qtd; a.custo += v; a.qtdCusto += m.qtd; } }
    else if (!m.entra && VENDA.includes(mv)) { a.vendido += v; if (!rf) { a.qtd -= m.qtd; a.realizado += v - baixa(a, m.qtd); } }
    else if (VOLTOU.includes(mv) && m.entra) {
      a.voltou += v;
      if (mv === 'restituicao de capital' && !rf) a.custo = Math.max(0, a.custo - v);          // devolve parte do que pagou
      else if (mv === 'resgate' && !rf) {
        // Fundo encerrado. Se voltou bem menos que o custo, o fundo foi incorporado por outro (ex.: RBRF11 → RBRX11):
        // não é perda; o custo passa para o fundo novo (acertado depois de ler a posição)
        a.qtd -= m.qtd; const c = baixa(a, m.qtd);
        if (c > 0 && v < c * .3) { a.realizado += v; a.incorporado = {data: m.data, custo: c - v}; } else a.realizado += v - c;
      }
      else if (!rf) a.realizado += v;                                                              // leilão das frações
    }
    else if (MAIS_COTAS.includes(mv) && m.entra) { a.qtd += m.qtd; if (!rf) a.qtdCusto += m.qtd; }
    else if (MENOS_COTAS.includes(mv) && !m.entra) { a.qtd -= m.qtd; if (!rf) a.realizado -= baixa(a, m.qtd); }
  }
  for (const p of pos) {
    const a = pegar(p.chave, p.nome);
    Object.assign(a, {qtd: p.qtd, valor: p.valor, preco: p.preco, temPos: true, classe: p.classe || a.classe, posData: p.data});
  }
  const temPos = pos.length > 0;
  // Fundo incorporado: o custo vai para o ativo que apareceu na carteira sem compra perto da mesma data
  for (const a of Object.values(ativos).filter(x => x.incorporado)) {
    const d = a.incorporado.data;
    const alvo = Object.values(ativos).filter(x => x !== a && x.classe === a.classe && x.qtd > x.qtdCusto + .01 && x.movs.length
        && Math.abs(U.diasEntre(x.movs[0].data, d)) <= 120)
      .sort((x, y) => Math.abs(U.diasEntre(x.movs[0].data, d)) - Math.abs(U.diasEntre(y.movs[0].data, d)))[0];
    if (!alvo) continue;
    alvo.custo += a.incorporado.custo; alvo.qtdCusto = alvo.qtd; alvo.veioDe = a.cod; a.incorporadoEm = alvo.cod;
  }
  const lista = Object.values(ativos).map(a => {
    a.comprado = U.cent(a.comprado); a.vendido = U.cent(a.vendido); a.voltou = U.cent(a.voltou);
    a.qtd = Math.round(a.qtd * 1e6) / 1e6;
    // Sem a posição, a quantidade é uma conta aproximada (eventos antigos ou fora da planilha podem faltar)
    if (!a.temPos) { if (temPos) a.qtd = 0; a.estimado = !temPos && a.classe !== 'Renda fixa'; }
    // Preço médio e quanto pagou pelas cotas de hoje. Comprou antes da planilha (cotas de hoje > cotas conhecidas)? fica aproximado (≈)
    a.precoMedio = a.classe !== 'Renda fixa' ? pm(a) || (a.qtdComprada > 0 ? a.comprado / a.qtdComprada : 0) : 0;
    a.custoParcial = a.classe !== 'Renda fixa' && a.qtd > a.qtdCusto + .01;
    a.pagou = a.classe !== 'Renda fixa' && a.precoMedio && a.qtd > 0 ? U.cent(a.precoMedio * a.qtd) : null;
    a.realizado = U.cent(a.realizado);
    const umAno = U.somarMesData(U.hoje(), -12);
    a.prov12 = U.cent(a.movs.filter(m => PROVENTO[s(m.mov)] && m.data > umAno).reduce((t, m) => t + (m.entra ? +m.valor : -m.valor), 0));
    if (a.pagou && a.valor != null) { a.ganho = U.cent(a.valor - a.pagou); a.ganhoPct = a.ganho / a.pagou; }
    // Retorno total: o que ganhou ou perdeu no preço + proventos (+ o que já realizou vendendo uma parte)
    a.retorno = U.cent((a.ganho || 0) + a.proventos + a.realizado);
    a.base = a.classe === 'Renda fixa' ? 0 : a.pagou || a.comprado || 0;   // renda fixa: a planilha não traz todas as aplicações
    a.retornoPct = a.base ? a.retorno / a.base : null;
    a.yoc = a.pagou ? a.prov12 / a.pagou : null;
    a.rendAtual = a.valor ? a.prov12 / a.valor : null;
    a.ativo = a.temPos ? a.qtd > 0 || a.valor > 0 : !temPos && a.qtd > 0.0001;
    a.onde = [...a.insts].map(i => /inter/i.test(i) ? 'Inter' : /nu ?invest|nu investimentos/i.test(i) ? 'NuInvest' : i.split(' ')[0]).filter((v, i, l) => l.indexOf(v) === i).join(' · ');
    return a;
  });
  const datas = movs.map(m => m.data);
  return {lista, temPos, posData: pos[0]?.data || '', de: datas[0] || '', ate: datas[datas.length - 1] || '', nMovs: movs.length};
};

// ---------- Tela ----------
const filtro = () => U.pref('carteira-classe') || '';
K.html = function () {
  const c = K.calcular();
  const botao = `<label class="bt">📥 Importar da B3<input id="b3-arq" type="file" accept=".xlsx,.xls" multiple hidden></label>`;
  if (!c.lista.length) return `<h2 class="tit" style="margin-top:28px">Carteira na B3 ${botao}</h2>
    <div class="caixa vazio">Ações, FIIs, renda fixa e Tesouro, com quanto cada um rendeu.<br>
    Entre em <b>investidor.b3.com.br</b> → <b>Extratos</b> e baixe em Excel a <b>Movimentação</b> (tudo o que entrou e saiu) e a <b>Posição</b> (quanto vale hoje).<br>Depois toque em 📥 Importar da B3 e escolha os dois arquivos.</div>`;

  const hoje = U.hoje(), umAno = U.somarMesData(hoje, -12);
  const todosProv = c.lista.flatMap(a => a.movs.filter(m => PROVENTO[s(m.mov)]).map(m => ({...m, classe: a.classe, val: m.entra ? +m.valor : -m.valor})));
  const prov12 = U.cent(todosProv.filter(m => m.data > umAno).reduce((t, m) => t + m.val, 0));
  const provTotal = U.cent(todosProv.reduce((t, m) => t + m.val, 0));
  const valorHoje = U.cent(c.lista.reduce((t, a) => t + (a.valor || 0), 0));
  const porClasse = CLASSES.map(cl => {
    const as = c.lista.filter(a => a.classe === cl);
    return {cl, n: as.filter(a => a.ativo).length, total: as.length, valor: U.cent(as.reduce((t, a) => t + (a.valor || 0), 0)),
      prov12: U.cent(todosProv.filter(m => m.classe === cl && m.data > umAno).reduce((t, m) => t + m.val, 0))};
  }).filter(x => x.total);
  const f = porClasse.some(x => x.cl === filtro()) ? filtro() : '';
  const verVendidos = U.pref('carteira-vendidos') === '1';
  const daClasse = c.lista.filter(a => !f || a.classe === f);
  // Ordem: tocar no título da coluna (de novo inverte)
  const [oc, od] = (U.pref('carteira-ordem') || 'valor:desc').split(':');
  const val = {cod: a => a.cod, qtd: a => a.qtd, pm: a => a.precoMedio, pagou: a => a.pagou ?? -1, valor: a => a.valor ?? -1,
    ganho: a => a.ativo ? a.ganhoPct ?? -9 : a.base ? a.realizado / a.base : -9, prov: a => a.proventos, ret: a => a.retornoPct ?? -9, yoc: a => a.yoc ?? -1}[oc] || (a => a.valor ?? -1);
  const mostrar = daClasse.filter(a => verVendidos || a.ativo)
    .sort((a, b) => (b.ativo - a.ativo) || ((val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * (od === 'asc' ? 1 : -1)) || a.cod.localeCompare(b.cod));
  const th = (k, txt, tit = '') => `<th><button type="button" class="ord-bt${oc === k ? ' ativo' : ''}" data-cord="${k}" title="${tit || 'Ordenar'}">${txt}${oc === k ? (od === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
  const pct = v => v == null ? '' : `${v >= 0 ? '+' : ''}${(v * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%`;
  const cor = v => v > .005 ? 'entra' : v < -.005 ? 'sai' : '';
  const din = v => (v > 0 ? '+' : '') + U.dinheiro(v);
  const vendidos = daClasse.filter(a => !a.ativo).length;
  const qtdTxt = a => a.classe === 'Renda fixa' ? '' : (a.estimado ? '≈ ' : '') + a.qtd.toLocaleString('pt-BR', {maximumFractionDigits: 2});

  // Proventos por ano e classe (tabela pequena)
  const anos = [...new Set(todosProv.map(m => m.data.slice(0, 4)))].sort().reverse();
  const clProv = CLASSES.filter(cl => todosProv.some(m => m.classe === cl));
  const somaAno = (ano, cl) => U.cent(todosProv.filter(m => m.data.startsWith(ano) && (!cl || m.classe === cl)).reduce((t, m) => t + m.val, 0));

  return `<h2 class="tit" style="margin-top:28px">Carteira na B3 ${botao}</h2>
    <div class="kpis">
      <div class="kpi"><small>Vale hoje</small><b class="n">${c.temPos ? U.dinheiro(valorHoje) : '—'}</b><span>${c.temPos ? 'posição de ' + U.dataBR(c.posData) : 'importe a Posição da B3'}</span></div>
      <div class="kpi"><small>Proventos em 12 meses</small><b class="n">${U.dinheiro(prov12)}</b><span>média de ${U.dinheiro(prov12 / 12)} por mês</span></div>
      <div class="kpi sobra"><small>Proventos desde ${c.de ? c.de.slice(0, 4) : '—'}</small><b class="n">${U.dinheiro(provTotal)}</b><span>rendimentos, dividendos, JCP e juros</span></div>
    </div>
    <div class="cart-classes">
      <button class="cart-cl${!f ? ' ativo' : ''}" data-cl=""><b>Tudo</b><span>${c.lista.filter(a => a.ativo).length} ativos</span></button>
      ${porClasse.map(x => `<button class="cart-cl${f === x.cl ? ' ativo' : ''}" data-cl="${esc(x.cl)}"><b>${ICONE[x.cl]} ${esc(x.cl)}</b>
        <span>${c.temPos ? U.dinheiro(x.valor) : x.n + ' ativos'}</span><span>${U.dinheiro(x.prov12)} em 12 meses</span></button>`).join('')}
    </div>
    <div class="caixa rolar" style="margin-top:12px"><table class="tabela cart-tab">
      <thead><tr>${th('cod', 'Ativo')}${th('qtd', 'Cotas')}${th('pm', 'Preço médio')}${th('pagou', 'Pagou', 'Preço médio × cotas de hoje')}${th('valor', 'Vale hoje')}
        ${th('ganho', 'Ganho/perda', 'No preço: vale hoje − pagou (vendidos: resultado da venda)')}${th('prov', 'Proventos')}${th('ret', 'Retorno total', 'Ganho/perda + proventos + vendas')}${th('yoc', 'Yield on cost', 'Proventos de 12 meses ÷ o que pagou')}</tr></thead>
      <tbody>${mostrar.map(a => `<tr data-ativo="${esc(a.chave)}" class="${a.ativo ? '' : 'vendido'}" tabindex="0">
        <td><b>${ICONE[a.classe] || ''} ${esc(a.cod)}</b>${a.ativo ? '' : ' <span class="pill">vendido</span>'}<br><span class="mut" style="font-size:12px">${esc(a.nome.slice(0, 40))}${a.onde ? ' · ' + esc(a.onde) : ''}</span></td>
        <td class="n">${qtdTxt(a)}</td>
        <td class="n">${a.precoMedio ? (a.custoParcial ? '≈ ' : '') + U.dinheiro(a.precoMedio) : '<span class="mut">—</span>'}</td>
        <td class="n">${a.pagou != null ? (a.custoParcial ? '≈ ' : '') + U.dinheiro(a.pagou) : '<span class="mut">—</span>'}</td>
        <td class="n"><b>${a.valor != null ? U.dinheiro(a.valor) : '<span class="mut">—</span>'}</b></td>
        <td class="n ${cor(a.ativo ? a.ganho : a.realizado)}">${a.ativo ? (a.ganho != null ? `${din(a.ganho)}<br><small>${pct(a.ganhoPct)}</small>` : '<span class="mut">—</span>') : (a.incorporado ? `<small class="mut">incorporado${a.incorporadoEm ? ' em ' + esc(a.incorporadoEm) : ''}</small>` : a.comprado ? `${din(a.realizado)}<br><small>na venda</small>` : '<span class="mut">—</span>')}</td>
        <td class="n entra">${a.proventos ? U.dinheiro(a.proventos) : '<span class="mut">—</span>'}</td>
        <td class="n ${cor(a.retorno)}"><b>${a.base ? din(a.retorno) : '<span class="mut">—</span>'}</b>${a.retornoPct != null && a.base ? `<br><small>${pct(a.retornoPct)}</small>` : ''}</td>
        <td class="n">${a.yoc != null ? (a.yoc * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + '%' : '<span class="mut">—</span>'}</td></tr>`).join('') || '<tr><td colspan="9" class="mut">Nenhum ativo aqui.</td></tr>'}</tbody></table></div>
    <div class="acoes" style="margin-top:8px;justify-content:space-between;flex-wrap:wrap">
      ${vendidos ? `<label class="check" style="font-size:14px"><input type="checkbox" id="b3-vendidos"${verVendidos ? ' checked' : ''}> Mostrar os que já vendi (${vendidos})</label>` : '<span></span>'}
      <button class="bt peq perigo" id="b3-apagar">🗑 Apagar dados da B3</button>
    </div>
    ${estatisticas(c, todosProv)}
    ${anos.length ? `<h3 style="margin:18px 0 6px;font-size:16px">Proventos por ano</h3>
    <div class="caixa rolar"><table class="tabela">
      <thead><tr><th>Ano</th>${clProv.map(cl => `<th>${esc(cl)}</th>`).join('')}<th>Total</th></tr></thead>
      <tbody>${anos.map(ano => `<tr><td><b>${ano}</b></td>${clProv.map(cl => `<td class="n">${U.dinheiro(somaAno(ano, cl))}</td>`).join('')}<td class="n"><b>${U.dinheiro(somaAno(ano))}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
    <p class="mut" style="font-size:13px">Movimentação de ${U.dataBR(c.de)} a ${U.dataBR(c.ate)} (${c.nMovs} linhas)${c.temPos ? ` · posição de ${U.dataBR(c.posData)}` : ''}.
      ${c.temPos ? 'Para atualizar os valores, baixe a Posição de novo e importe.' : 'Sem a Posição, as cotas são uma conta aproximada (≈) e o valor de hoje fica em branco.'}
      Toque num ativo para ver tudo o que aconteceu com ele.</p>`;
};

K.ligar = function (main) {
  const arq = $('b3-arq');
  if (arq) arq.onchange = async () => {
    try { await K.importar([...arq.files]); } catch (e) { U.toast('Não consegui importar: ' + e.message); }
    App.desenhar();
  };
  main.querySelectorAll('[data-cord]').forEach(b => b.onclick = () => {
    const [oc, od] = (U.pref('carteira-ordem') || 'valor:desc').split(':'), k = b.dataset.cord;
    U.pref('carteira-ordem', `${k}:${oc === k ? (od === 'asc' ? 'desc' : 'asc') : (k === 'cod' ? 'asc' : 'desc')}`); App.desenhar();
  });
  main.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => { U.pref('carteira-classe', b.dataset.cl); App.desenhar(); });
  const v = $('b3-vendidos'); if (v) v.onchange = () => { U.pref('carteira-vendidos', v.checked ? '1' : ''); App.desenhar(); };
  const ap = $('b3-apagar'); if (ap) ap.onclick = () => Dlg.abrir({
    titulo: 'Apagar dados da B3',
    corpo: '<p style="margin:0">Apaga a movimentação e a posição importadas da B3 (só desta parte; contas e lançamentos ficam como estão). Dá para importar de novo depois.</p>',
    textoSalvar: '🗑 Apagar',
    salvar: async () => {
      const itens = [...Banco.de('b3mov'), ...Banco.de('b3pos')].map(U.copia);
      await Banco.apagar(itens.map(x => x.id));
      U.toast(`${itens.length} itens da B3 apagados`, () => Banco.salvar(itens));
    }
  });
  main.querySelectorAll('[data-ativo]').forEach(tr => {
    const abrir = () => detalhe(tr.dataset.ativo);
    tr.onclick = abrir; tr.onkeydown = e => { if (e.key === 'Enter') abrir(); };
  });
};

// Tudo o que aconteceu com um ativo
// ---------- Estatísticas ----------
// Números da carteira (sem a renda fixa, que não tem preço médio): pagou × vale hoje, retorno, proventos por mês,
// peso de cada classe e os rankings. São só fatos para comparar: não é recomendação de compra ou venda.
function estatisticas(c, todosProv) {
  const at = c.lista.filter(a => a.ativo && a.classe !== 'Renda fixa' && a.pagou != null && a.valor != null);
  if (!at.length && !todosProv.length) return '';
  const pagou = U.cent(at.reduce((t, a) => t + a.pagou, 0)), vale = U.cent(at.reduce((t, a) => t + a.valor, 0));
  const ganho = U.cent(vale - pagou), provAt = U.cent(at.reduce((t, a) => t + a.proventos, 0));
  const realizado = U.cent(c.lista.reduce((t, a) => t + (a.realizado || 0), 0));
  const parcial = at.some(a => a.custoParcial);
  const din = v => (v > 0 ? '+' : '') + U.dinheiro(v), cor = v => v > .005 ? 'entra' : v < -.005 ? 'sai' : '';
  const pct = v => `${v >= 0 ? '+' : ''}${(v * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%`;
  // Proventos dos últimos 24 meses
  const hoje = U.mesDe(U.hoje()), meses = [];
  for (let i = 23; i >= 0; i--) { const m = U.somarMes(hoje, -i); meses.push({mes: m, entra: U.cent(todosProv.filter(x => x.data.startsWith(m)).reduce((t, x) => t + x.val, 0)), sai: 0}); }
  // Peso de cada classe no que vale hoje (com a renda fixa)
  const comValor = c.lista.filter(a => a.valor > 0), total = comValor.reduce((t, a) => t + a.valor, 0) || 1;
  const pesos = CLASSES.map(cl => ({cl, v: comValor.filter(a => a.classe === cl).reduce((t, a) => t + a.valor, 0)})).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const lista = (titulo, itens, txt) => `<div><b style="font-size:14px">${titulo}</b>${itens.length ? itens.map(a => `<div class="item" style="padding:5px 0" data-ativo="${esc(a.chave)}" role="button" tabindex="0"><div class="t" style="font-size:14px">${ICONE[a.classe] || ''} ${esc(a.cod)}</div><div class="v n" style="font-size:14px">${txt(a)}</div></div>`).join('') : '<p class="mut" style="margin:4px 0">—</p>'}</div>`;
  const porRet = at.filter(a => a.retornoPct != null).sort((a, b) => b.retornoPct - a.retornoPct);
  const porYoc = at.filter(a => a.yoc > 0).sort((a, b) => b.yoc - a.yoc);
  return `<h3 style="margin:18px 0 6px;font-size:16px">📊 Estatísticas <small class="mut" style="font-weight:500">ações, FIIs e BDRs que você tem hoje</small></h3>
    ${at.length ? `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi"><small>Pagou</small><b class="n">${parcial ? '≈ ' : ''}${U.dinheiro(pagou)}</b><span>preço médio × cotas de hoje</span></div>
      <div class="kpi"><small>Ganho/perda no preço</small><b class="n ${cor(ganho)}">${din(ganho)}</b><span>${pagou ? pct(ganho / pagou) : ''} · vale hoje ${U.dinheiro(vale)}</span></div>
      <div class="kpi"><small>Retorno total</small><b class="n ${cor(ganho + provAt)}">${din(U.cent(ganho + provAt))}</b><span>preço + ${U.dinheiro(provAt)} de proventos${pagou ? ' · ' + pct((ganho + provAt) / pagou) : ''}</span></div>
      <div class="kpi"><small>Vendas</small><b class="n ${cor(realizado)}">${din(realizado)}</b><span>resultado do que já vendeu</span></div>
    </div>` : ''}
    <div class="grade" style="margin-top:10px">
      <section class="caixa largo"><h3>Proventos por mês <small>últimos 24 meses</small></h3>${Graficos.meses(meses, {so: 'Proventos', largo: innerWidth > 700})}</section>
      ${pesos.length ? `<section class="caixa"><h3>Peso de cada classe <small>no que vale hoje</small></h3>
        ${pesos.map(x => `<div class="gbar" style="cursor:default"><span class="nome">${ICONE[x.cl]} ${esc(x.cl)}</span><span class="trilho"><i style="width:${(x.v / total * 100).toFixed(1)}%"></i></span>
          <span class="val">${Math.round(x.v / total * 100)}%<small>${U.dinheiro(x.v)}</small></span></div>`).join('')}</section>` : ''}
      ${at.length ? `<section class="caixa">${lista('🏆 Maior yield on cost <small class="mut" style="font-weight:500">(proventos 12m ÷ pagou)</small>', porYoc.slice(0, 5), a => (a.yoc * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + '%')}</section>
      <section class="caixa">${lista('📈 Melhor retorno total', porRet.slice(0, 5), a => `<span class="${cor(a.retorno)}">${pct(a.retornoPct)}</span>`)}</section>
      <section class="caixa">${lista('📉 Pior retorno total', porRet.slice(-5).reverse(), a => `<span class="${cor(a.retorno)}">${pct(a.retornoPct)}</span>`)}</section>` : ''}
    </div>
    <p class="mut" style="font-size:12px;margin:6px 0 0">${parcial ? '≈ Alguns ativos têm compras antes de ' + U.dataBR(c.de) + ' (fora da planilha): o preço médio deles usa só as compras conhecidas. ' : ''}São números para comparar, não recomendação de compra ou venda.</p>`;
}

function detalhe(k) {
  const a = K.calcular().lista.find(x => x.chave === k);
  if (!a) return;
  const linha = (rot, v, cls = '') => `<div class="item" style="padding:4px 0"><div class="s" style="color:var(--ink)">${rot}</div><b class="n ${cls}">${v}</b></div>`;
  Dlg.abrir({
    titulo: `${ICONE[a.classe] || ''} ${a.cod}`,
    largo: true,
    corpo: `<p class="mut" style="margin:0 0 8px">${esc(a.nome)} · ${esc(a.classe)}${a.onde ? ' · ' + esc(a.onde) : ''}</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 24px">
        ${a.classe !== 'Renda fixa' ? linha('Cotas hoje', (a.estimado ? '≈ ' : '') + a.qtd.toLocaleString('pt-BR', {maximumFractionDigits: 2})) : ''}
        ${a.valor != null ? linha('Vale hoje', U.dinheiro(a.valor)) : ''}
        ${a.comprado ? linha('Comprei', U.dinheiro(a.comprado), 'sai') : ''}
        ${a.vendido ? linha(a.classe === 'Renda fixa' ? 'Venceu ou resgatei' : 'Vendi', U.dinheiro(a.vendido), 'entra') : ''}
        ${a.voltou ? linha('Outros valores (frações, restituição)', U.dinheiro(a.voltou), 'entra') : ''}
        ${Object.entries(a.porTipo).map(([t, v]) => linha(t, U.dinheiro(v), 'entra')).join('')}
        ${a.precoMedio ? linha('Preço médio de compra', (a.custoParcial ? '≈ ' : '') + U.dinheiro(a.precoMedio)) : ''}
        ${a.preco && a.precoMedio && a.ativo ? linha('Preço de hoje × preço médio', `${U.dinheiro(a.preco)} (${a.preco >= a.precoMedio ? '+' : ''}${((a.preco / a.precoMedio - 1) * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%)`, a.preco >= a.precoMedio ? 'entra' : 'sai') : ''}
        ${a.pagou != null ? linha('Pagou pelas cotas de hoje', (a.custoParcial ? '≈ ' : '') + U.dinheiro(a.pagou)) : ''}
        ${a.ganho != null ? linha('Ganho/perda no preço', `${a.ganho >= 0 ? '+' : ''}${U.dinheiro(a.ganho)}`, a.ganho >= 0 ? 'entra' : 'sai') : ''}
        ${a.incorporado ? linha('Fundo incorporado', `${U.dataBR(a.incorporado.data)}${a.incorporadoEm ? ' → ' + esc(a.incorporadoEm) + ' (o custo foi junto)' : ''}`) : ''}
        ${a.veioDe ? linha('Veio da incorporação de', esc(a.veioDe) + ' (custo de lá)') : ''}
        ${a.realizado ? linha('Resultado das vendas', `${a.realizado >= 0 ? '+' : ''}${U.dinheiro(a.realizado)}`, a.realizado >= 0 ? 'entra' : 'sai') : ''}
        ${a.base ? linha('Retorno total (preço + proventos + vendas)', `${a.retorno >= 0 ? '+' : ''}${U.dinheiro(a.retorno)}${a.retornoPct != null ? ` (${(a.retornoPct * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%)` : ''}`, a.retorno >= 0 ? 'entra' : 'sai') : ''}
        ${a.prov12 ? linha('Proventos em 12 meses', U.dinheiro(a.prov12), 'entra') : ''}
        ${a.yoc ? linha('Yield on cost (12 meses ÷ pagou)', (a.yoc * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%') : ''}
        ${a.rendAtual ? linha('Rendimento atual (12 meses ÷ vale hoje)', (a.rendAtual * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%') : ''}
        ${a.yoc ? linha('Anos para os proventos pagarem o que pagou', (1 / a.yoc).toLocaleString('pt-BR', {maximumFractionDigits: 1})) : ''}
        ${a.ultimoProv ? linha('Último provento', `${U.dataBR(a.ultimoProv.data)} · ${U.dinheiro(a.ultimoProv.valor)}`) : ''}
      </div>
      ${a.custoParcial || a.vendeuSemCusto ? `<p class="mut" style="font-size:12px;margin:6px 0 0">≈ Parte das cotas foi comprada antes de ${U.dataBR(a.movs[0]?.data)} (fora da planilha da B3): o preço médio usa só as compras conhecidas.</p>` : ''}
      <div style="max-height:320px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin-top:10px">
        <table class="tabela" style="font-size:13px"><thead><tr><th>Data</th><th style="text-align:left">Movimento</th><th>Cotas</th><th>Valor</th></tr></thead><tbody>
        ${a.movs.slice().reverse().map(m => `<tr><td>${U.dataBR(m.data)}</td><td style="text-align:left;white-space:normal">${esc(m.mov)}${/inter/i.test(m.inst) ? '' : ' <span class="mut">· ' + esc((m.inst || '').split(' ').slice(0, 2).join(' ')) + '</span>'}</td>
          <td class="n">${PROVENTO[s(m.mov)] ? `<span class="mut">${m.qtd ? m.qtd.toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' cotas' : ''}</span>` : m.qtd ? (m.entra ? '+' : '−') + m.qtd.toLocaleString('pt-BR', {maximumFractionDigits: 2}) : ''}</td>
          <td class="n ${m.valor ? (m.entra ? 'entra' : 'sai') : ''}">${m.valor ? U.dinheiro(m.valor) : ''}</td></tr>`).join('')}
        </tbody></table></div>`
  });
}
}
