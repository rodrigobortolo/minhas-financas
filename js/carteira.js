// Carteira na B3: ações, FIIs, renda fixa e Tesouro, lidos das planilhas da Área do Investidor da B3
// (investidor.b3.com.br → Extratos). Fica na aba Metas, embaixo dos investimentos.
//
// Dois tipos de planilha:
//   Movimentação: tudo o que entrou e saiu (compras, vendas, rendimentos, dividendos, JCP, juros…)
//     → cada linha vira um item {tipo: 'b3mov', data, cod, nome, mov, entra, qtd, preco, valor, inst}
//   Posição: o que você tem hoje e quanto vale
//     → cada ativo vira um item {tipo: 'b3pos', chave, cod, nome, classe, qtd, preco, valor, data}
//     → e uma foto dela fica guardada em {tipo: 'b3hist', data, total, ativos: {cod: [qtd, preco, valor]}}, para comparar depois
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

const idFoto = data => `b3h-${Banco.perfil}-${data}`;
const foto = (pos, data) => ({id: idFoto(data), tipo: 'b3hist', data, total: U.cent(pos.reduce((t, p) => t + p.valor, 0)),
  ativos: Object.fromEntries(pos.map(p => [p.chave, [p.qtd, p.preco, p.valor]]))});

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
  let novos = 0, antiga = false;
  for (const x of movs) { const e = Banco.pegar(x.id); if (e) antes.push(U.copia(e)); else novos++; gravar.push(x); }
  if (pos.length) {
    // A posição nova substitui a antiga inteira (o que sumiu foi vendido ou venceu)
    const ids = new Set(pos.map(p => p.id));
    const velha = Banco.de('b3pos'), dataVelha = velha[0]?.data || '';
    // Guarda uma foto de cada posição (a que já estava aqui também, se ainda não tinha)
    for (const f of [velha.length && !Banco.pegar(idFoto(dataVelha)) ? foto(velha, dataVelha) : null, foto(pos, dataPos)]) {
      if (!f || gravar.some(x => x.id === f.id)) continue;
      const e = Banco.pegar(f.id); if (e) antes.push(U.copia(e));
      gravar.push(f);
    }
    // Arquivo mais antigo que a posição de agora: entra só no histórico
    antiga = dataPos < dataVelha;
    if (!antiga) {
      for (const p of velha) { antes.push(U.copia(p)); if (!ids.has(p.id)) apagar.push(p.id); }
      gravar.push(...pos);
    }
  }
  await Banco.salvar(gravar);
  if (apagar.length) await Banco.apagar(apagar);
  const partes = [];
  if (movs.length) partes.push(`${novos} movimentos novos${movs.length - novos ? ` (${movs.length - novos} já estavam aqui)` : ''}`);
  if (pos.length) partes.push(`posição de ${U.dataBR(dataPos)} com ${pos.length} ativos${antiga ? ' (mais antiga que a atual: só no histórico)' : ''}`);
  if (ignorados) partes.push(`${ignorados} arquivo(s) sem dados da B3`);
  const novosIds = gravar.filter(x => !antes.some(a => a.id === x.id)).map(x => x.id);
  U.toast('B3: ' + partes.join(', '), async () => { await Banco.apagar(novosIds); await Banco.salvar(antes); });
};

// ---------- As contas ----------
// Trocas de código: o ativo mudou de nome (CVBI11 → PCIP11) ou o fundo foi incorporado por outro (BCFF11 → BTHF11).
// Na planilha, o código novo aparece pela primeira vez numa linha "Atualização". O antigo é o que:
//   tem "Atualização" no mesmo dia e "Resgate" logo depois (incorporado), ou
//   para de ter compras e vendas nesse dia com a mesma quantidade de cotas (só mudou o nome).
// Devolve Map(id da linha → {de, volta}), com volta = dinheiro que o fundo antigo ainda devolveu.
function acharTrocas(movs) {
  const trocas = new Map(), porCod = {}, usados = new Set();
  for (const m of movs) (porCod[m.cod] ||= []).push(m);
  const tem = (ms, d) => ms.filter(m => m.data <= d).reduce((q, m) => { const mv = s(m.mov);
    return COMPRA.includes(mv) && m.entra || MAIS_COTAS.includes(mv) && m.entra ? q + m.qtd : (VENDA.includes(mv) || MENOS_COTAS.includes(mv)) && !m.entra ? q - m.qtd : q; }, 0);
  for (const m of movs) {
    if (s(m.mov) !== 'atualizacao' || !m.entra || porCod[m.cod][0] !== m || classeDe(m.cod, m.nome) === 'Renda fixa') continue;
    const outros = Object.keys(porCod).filter(c => c !== m.cod && !usados.has(c) && porCod[c][0].data < m.data && /^[A-Z]{4}\d{1,2}$/.test(c));
    const resgate = c => porCod[c].find(x => s(x.mov) === 'resgate' && x.entra && x.data >= m.data && U.diasEntre(m.data, x.data) <= 30);
    let de = outros.find(c => resgate(c) && porCod[c].some(x => x.data === m.data && s(x.mov) === 'atualizacao'));
    const volta = de ? +resgate(de).valor || 0 : 0;
    if (!de) {
      const iguais = outros.filter(c => Math.abs(tem(porCod[c], m.data) - m.qtd) < .001 && m.qtd > 0 && !porCod[c].some(x => x.data > m.data && !PROVENTO[s(x.mov)] && !ehDireito(s(x.mov))));
      const mesmoNome = iguais.filter(c => porCod[c].some(x => s(x.nome) === s(m.nome)));
      // Sem o nome igual, só aceita se o começo ou o fim do nome combinar (evita juntar dois ativos que só têm as mesmas cotas)
      const parecido = iguais.filter(c => palavras(porCod[c].at(-1).nome).filter(p => palavras(m.nome).includes(p)).length >= 2);
      de = mesmoNome[0] || (parecido.length === 1 ? parecido[0] : null);
    }
    if (de) { usados.add(de); trocas.set(m.id, {de, volta}); }
  }
  return trocas;
}
const palavras = n => s(n).split(/[^a-z0-9]+/).filter(p => p.length > 3 && !/^(fundo|imob\w*|inv\w*|resp\w*|ltda|real|estate|renda|brasil|banco)$/.test(p));

// Junta movimentos e posição por ativo
K.calcular = function () {
  const movs = Banco.de('b3mov').filter(m => !ehDireito(s(m.mov))).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  const pos = Banco.de('b3pos');
  const ativos = {};
  const trocas = acharTrocas(movs);
  const pegar = (k, nome) => ativos[k] ||= {chave: k, cod: k, nome, classe: classeDe(k, k + ' - ' + nome), qtd: 0, qtdComprada: 0, comprado: 0, vendido: 0, voltou: 0,
    proventos: 0, porTipo: {}, ultimoProv: null, valor: null, preco: 0, temPos: false, movs: [], insts: new Set(),
    custo: 0, qtdCusto: 0, realizado: 0, vendeuSemCusto: false, eventos: [], fatores: []};
  // Preço médio do jeito da Receita: compra soma custo e cotas; venda tira cotas pelo preço médio (o preço médio não muda);
  // desdobro e bonificação só aumentam as cotas. A diferença na venda é o resultado realizado.
  const pm = a => a.qtdCusto > 0 ? a.custo / a.qtdCusto : 0;
  const baixa = (a, q) => { const c = Math.min(q, Math.max(0, a.qtdCusto)) * pm(a); if (q > a.qtdCusto + .001) a.vendeuSemCusto = true;
    a.custo = Math.max(0, a.custo - c); a.qtdCusto = Math.max(0, a.qtdCusto - q);
    if (a.qtdCusto < .001) for (const e of a.eventos) if (e.tipo === 'compra') e.saiu = true;      // vendeu tudo: as compras de antes não contam mais
    return c; };
  // Desdobro, bonificação e troca: as compras de antes passam a valer pelas cotas de hoje (10 cotas de R$ 100 → 100 de R$ 10)
  const multiplicar = (a, f, data) => { a.fatores.push({data, f}); for (const e of a.eventos) if (e.tipo === 'compra' && !e.saiu) e.cotas *= f; };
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
    const anotar = (tipo, x = {}) => { if (!rf) a.eventos.push({tipo, data: m.data, qtd: m.qtd, cotas: m.qtd, valor: v, cod: m.cod, ...x}); };
    const troca = trocas.get(m.id);
    if (troca && ativos[troca.de]?.qtdCusto > 0) {
      // O custo e as compras do código antigo continuam no novo
      const o = ativos[troca.de], f = m.qtd / o.qtdCusto, custo = Math.max(0, o.custo - troca.volta);
      a.eventos.push(...o.eventos.map(e => ({...e})));
      a.fatores.push(...o.fatores); multiplicar(a, f, m.data);
      anotar('troca', {de: o.cod, valor: custo});
      a.qtd += m.qtd; a.qtdCusto += m.qtd; a.custo += custo; a.comprado += custo; a.qtdComprada += m.qtd; a.veioDe = o.cod;
      o.eventos.push({tipo: 'virou', data: m.data, qtd: o.qtdCusto, valor: 0, cod: a.cod});
      for (const e of o.eventos) e.saiu = true;
      o.custo = 0; o.qtdCusto = 0; o.qtd = 0; o.incorporado = {data: m.data, custo}; o.incorporadoEm = a.cod; o.trocou = true;
      continue;
    }
    if (m.entra && COMPRA.includes(mv)) { a.comprado += v; if (!rf) { a.qtd += m.qtd; a.qtdComprada += m.qtd; a.custo += v; a.qtdCusto += m.qtd; anotar('compra'); } }
    else if (!m.entra && VENDA.includes(mv)) { a.vendido += v; if (!rf) { a.qtd -= m.qtd; const r = v - baixa(a, m.qtd); a.realizado += r; anotar('venda', {resultado: U.cent(r)}); } }
    else if (VOLTOU.includes(mv) && m.entra) {
      a.voltou += v;
      if (mv === 'restituicao de capital' && !rf) { a.custo = Math.max(0, a.custo - v); anotar('devolveu'); }          // devolve parte do que pagou
      else if (mv === 'resgate' && a.trocou) { /* já descontado do custo que foi para o código novo: não conta de novo */ }
      else if (mv === 'resgate' && !rf) {
        // Fundo encerrado. Se voltou bem menos que o custo, o fundo foi incorporado por outro (ex.: RBRF11 → RBRX11):
        // não é perda; o custo passa para o fundo novo (acertado depois de ler a posição)
        a.qtd -= m.qtd; const c = baixa(a, m.qtd);
        if (c > 0 && v < c * .3) { a.realizado += v; a.incorporado = {data: m.data, custo: c - v}; } else a.realizado += v - c;
      }
      else if (!rf) a.realizado += v;                                                              // leilão das frações
    }
    else if (MAIS_COTAS.includes(mv) && m.entra) { a.qtd += m.qtd; if (!rf) { if (a.qtdCusto > 0) multiplicar(a, (a.qtdCusto + m.qtd) / a.qtdCusto, m.data); a.qtdCusto += m.qtd; anotar(mv === 'desdobro' ? 'desdobro' : 'bonus'); } }
    else if (MENOS_COTAS.includes(mv) && !m.entra) { a.qtd -= m.qtd; if (!rf) { a.realizado -= baixa(a, m.qtd); a.tirouFracao = true; } }
  }
  for (const p of pos) {
    const a = pegar(p.chave, p.nome);
    Object.assign(a, {qtd: p.qtd, valor: p.valor, preco: p.preco, temPos: true, classe: p.classe || a.classe, posData: p.data});
  }
  const temPos = pos.length > 0;
  // Fundo incorporado: o custo vai para o ativo que apareceu na carteira sem compra perto da mesma data
  for (const a of Object.values(ativos).filter(x => x.incorporado && !x.trocou)) {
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
    // Proventos de uma cota em 12 meses, já no tamanho da cota de hoje (o mesmo pagamento em duas corretoras conta uma vez)
    const vistos = new Map();
    a.provCota12 = a.movs.filter(m => PROVENTO[s(m.mov)] && m.entra && m.data > umAno && m.qtd > 0).reduce((t, m) => {
      const k = [m.data, m.mov, m.preco].join('|'); if (!vistos.has(k)) vistos.set(k, m.inst); if (vistos.get(k) !== m.inst) return t;
      return t + m.valor / m.qtd / a.fatores.filter(f => f.data >= m.data).reduce((p, f) => p * f.f, 1); }, 0);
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

  return `<h2 class="tit" style="margin-top:28px">Carteira na B3 <span class="acoes">${c.temPos ? '<button type="button" class="bt" id="b3-aporte">💰 Tenho um valor para investir</button>' : ''}${botao}</span></h2>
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
        <td class="n ${cor(a.ativo ? a.ganho : a.realizado)}">${a.ativo ? (a.ganho != null ? `${din(a.ganho)}<br><small>${pct(a.ganhoPct)}</small>` : '<span class="mut">—</span>') : (a.incorporado ? `<small class="mut">${a.incorporadoEm ? 'virou ' + esc(a.incorporadoEm) : 'incorporado'}</small>` : a.comprado ? `${din(a.realizado)}<br><small>na venda</small>` : '<span class="mut">—</span>')}</td>
        <td class="n entra">${a.proventos ? U.dinheiro(a.proventos) : '<span class="mut">—</span>'}</td>
        <td class="n ${cor(a.retorno)}"><b>${a.base ? din(a.retorno) : '<span class="mut">—</span>'}</b>${a.retornoPct != null && a.base ? `<br><small>${pct(a.retornoPct)}</small>` : ''}</td>
        <td class="n">${a.yoc != null ? (a.yoc * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + '%' : '<span class="mut">—</span>'}</td></tr>`).join('') || '<tr><td colspan="9" class="mut">Nenhum ativo aqui.</td></tr>'}</tbody></table></div>
    <div class="acoes" style="margin-top:8px;justify-content:space-between;flex-wrap:wrap">
      ${vendidos ? `<label class="check" style="font-size:14px"><input type="checkbox" id="b3-vendidos"${verVendidos ? ' checked' : ''}> Mostrar os que já vendi (${vendidos})</label>` : '<span></span>'}
      <button class="bt peq perigo" id="b3-apagar">🗑 Apagar dados da B3</button>
    </div>
    ${estatisticas(c, todosProv)}
    ${evolucao()}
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
  if ($('b3-aporte')) $('b3-aporte').onclick = () => Aporte.abrir();
  main.querySelectorAll('[data-cord]').forEach(b => b.onclick = () => {
    const [oc, od] = (U.pref('carteira-ordem') || 'valor:desc').split(':'), k = b.dataset.cord;
    U.pref('carteira-ordem', `${k}:${oc === k ? (od === 'asc' ? 'desc' : 'asc') : (k === 'cod' ? 'asc' : 'desc')}`); App.desenhar();
  });
  main.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => { U.pref('carteira-classe', b.dataset.cl); App.desenhar(); });
  const v = $('b3-vendidos'); if (v) v.onchange = () => { U.pref('carteira-vendidos', v.checked ? '1' : ''); App.desenhar(); };
  const ap = $('b3-apagar'); if (ap) ap.onclick = () => Dlg.abrir({
    titulo: 'Apagar dados da B3',
    corpo: '<p style="margin:0">Apaga a movimentação e as posições importadas da B3 (só desta parte; contas e lançamentos ficam como estão). Dá para importar de novo depois.</p>',
    textoSalvar: '🗑 Apagar',
    salvar: async () => {
      const itens = [...Banco.de('b3mov'), ...Banco.de('b3pos'), ...Banco.de('b3hist')].map(U.copia);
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

// Evolução: uma linha por posição importada
function evolucao() {
  const fotos = Banco.de('b3hist').sort((a, b) => a.data < b.data ? 1 : -1);
  if (!fotos.length) return '';
  return `<h3 style="margin:18px 0 6px;font-size:16px">🗓️ Posições guardadas</h3>
    <div class="caixa rolar"><table class="tabela"><thead><tr><th>Data</th><th>Valia</th><th>Diferença para a anterior</th></tr></thead>
      <tbody>${fotos.map((f, i) => { const d = fotos[i + 1] ? U.cent(f.total - fotos[i + 1].total) : null;
        return `<tr><td>${U.dataBR(f.data)}</td><td class="n"><b>${U.dinheiro(f.total)}</b></td><td class="n ${corDe(d)}">${d == null ? '<span class="mut">—</span>' : sinal(d)}</td></tr>`; }).join('')}</tbody></table>
    <p class="mut" style="font-size:12px;margin:6px 0 0">Cada Posição que você importa fica guardada aqui. A diferença inclui o que você comprou ou vendeu no período.</p></div>`;
}

// ---------- Janela do ativo ----------
const corDe = v => v > .005 ? 'entra' : v < -.005 ? 'sai' : '';
const sinal = v => (v > 0 ? '+' : '') + U.dinheiro(v);
const pctDe = v => `${v > 0 ? '+' : ''}${(v * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%`;
const cotasTxt = q => q.toLocaleString('pt-BR', {maximumFractionDigits: 2});

// Cada compra comparada com o preço de hoje
function historico(a) {
  const rolar = t => `<div class="rolar"><table class="tabela cart-hist" style="font-size:13px"><thead><tr><th>Data</th><th>Cotas</th><th>Por cota</th><th class="so-pc">Total</th><th class="so-pc">Vale hoje</th><th>Resultado</th></tr></thead><tbody>${t}</tbody></table></div>`;
  const nota = (e, txt) => `<tr class="cart-nota"><td>${U.dataBR(e.data)}</td><td colspan="5" style="text-align:left;white-space:normal">${txt}</td></tr>`;
  // No celular as colunas Total e Vale hoje somem; o total vai embaixo do preço
  const total = v => `<br class="so-cel"><small class="mut so-cel">total ${U.dinheiro(v)}</small>`;
  const compara = a.ativo && a.preco > 0;
  const linha = e => {
    if (e.tipo === 'desdobro') return nota(e, `Desdobro: +${cotasTxt(e.qtd)} cotas, sem pagar`);
    if (e.tipo === 'bonus') return nota(e, `Bonificação: +${cotasTxt(e.qtd)} cotas, sem pagar`);
    if (e.tipo === 'devolveu') return nota(e, `Devolução de capital: ${U.dinheiro(e.valor)} (diminui o que você pagou)`);
    if (e.tipo === 'troca') return nota(e, `${esc(e.de)} virou ${esc(a.cod)}: ${cotasTxt(e.qtd)} cotas, com o custo de ${U.dinheiro(e.valor)}`);
    if (e.tipo === 'virou') return nota(e, `Virou ${esc(e.cod)}: as compras continuam lá`);
    if (e.tipo === 'venda') return `<tr><td>${U.dataBR(e.data)}<br><small class="mut">venda</small></td><td class="n">−${cotasTxt(e.qtd)}</td><td class="n">${U.dinheiro(e.qtd ? e.valor / e.qtd : 0)}${total(e.valor)}</td><td class="n so-pc">${U.dinheiro(e.valor)}</td>
      <td class="mut so-pc">—</td><td class="n ${corDe(e.resultado)}">${sinal(e.resultado)}</td></tr>`;
    const mudou = Math.abs(e.cotas - e.qtd) > .001, vale = e.cotas * a.preco, r = vale - e.valor;
    return `<tr${e.saiu ? ' class="vendido"' : ''}><td>${U.dataBR(e.data)}<br><small class="mut">compra${e.cod !== a.cod ? ' de ' + esc(e.cod) : ''}</small></td>
      <td class="n">${cotasTxt(e.cotas)}${mudou ? `<br><small class="mut">eram ${cotasTxt(e.qtd)}</small>` : ''}</td>
      <td class="n">${U.dinheiro(e.cotas ? e.valor / e.cotas : 0)}${mudou ? `<br><small class="mut">era ${U.dinheiro(e.valor / e.qtd)}</small>` : ''}${total(e.valor)}</td>
      <td class="n so-pc">${U.dinheiro(e.valor)}</td>
      ${e.saiu || !compara ? `<td class="so-pc"></td><td class="mut">${e.saiu ? (a.trocou ? '' : 'já vendida') : '—'}</td>`
        : `<td class="n so-pc">${U.dinheiro(vale)}</td><td class="n ${corDe(r)}">${sinal(U.cent(r))}<br><small>${pctDe(e.valor ? r / e.valor : 0)}</small></td>`}</tr>`;
  };
  if (!a.eventos.length) return '<p class="vazio">A planilha da B3 não traz as compras deste ativo.</p>';
  const parte = a.ativo && (a.tirouFracao || a.eventos.some((e, i) => (e.tipo === 'venda' || e.tipo === 'devolveu') && a.eventos.slice(0, i).some(x => x.tipo === 'compra' && !x.saiu)));
  return `${compara ? `<p class="mut" style="margin:0 0 6px;font-size:13px">Preço de ${U.dataBR(a.posData)}: <b>${U.dinheiro(a.preco)}</b> por cota. Para atualizar, importe a Posição de novo.</p>` : ''}
    ${rolar(a.eventos.map(linha).join('') + (compara && a.pagou != null ? `<tr class="cart-total"><td>Hoje</td><td class="n">${cotasTxt(a.qtd)}</td><td class="n">${a.custoParcial ? '≈ ' : ''}${U.dinheiro(a.precoMedio)}${total(a.pagou)}</td><td class="n so-pc">${a.custoParcial ? '≈ ' : ''}${U.dinheiro(a.pagou)}</td>
      <td class="n so-pc">${U.dinheiro(a.valor)}</td><td class="n ${corDe(a.ganho)}">${sinal(a.ganho)}<br><small>${pctDe(a.ganhoPct)}</small></td></tr>` : ''))}
    <p class="mut" style="font-size:12px;margin:6px 0 0">${parte ? 'Você já vendeu ou recebeu de volta uma parte: ela sai pelo preço médio, por isso a linha Hoje não é a soma das compras. ' : ''}Só o preço: os proventos (${U.dinheiro(a.proventos)}) estão no Resumo.</p>
    ${precosGuardados(a)}`;
}
function precosGuardados(a) {
  const f = Banco.de('b3hist').filter(x => x.ativos?.[a.chave]?.[1]).sort((x, y) => x.data < y.data ? 1 : -1);
  return f.length < 2 ? '' : `<p class="mut" style="font-size:13px;margin:12px 0 4px"><b>Preço em cada posição guardada</b></p>
    <div class="acoes" style="gap:6px">${f.map(x => `<span class="pill">${U.dataBR(x.data)} · ${U.dinheiro(x.ativos[a.chave][1])}</span>`).join('')}</div>`;
}

// ---------- E se… (só faz contas: nada é gravado) ----------
K.seCotaFor = (a, preco) => { const valor = U.cent(a.qtd * preco), ganho = U.cent(valor - a.pagou);
  return {valor, muda: U.cent(valor - a.valor), ganho, ganhoPct: a.pagou ? ganho / a.pagou : 0, retorno: U.cent(ganho + a.proventos + a.realizado)}; };
K.seComprar = (a, qtd, preco) => { const gasta = U.cent(qtd * preco), cotas = a.qtd + qtd, pagou = U.cent(a.pagou + gasta);
  return {gasta, cotas, pagou, precoMedio: pagou / cotas, porMes: U.cent(a.provCota12 * cotas / 12), antes: U.cent(a.provCota12 * a.qtd / 12)}; };

const linhaDe = (rot, v, cls = '') => `<div class="item" style="padding:5px 0"><div class="s" style="color:var(--ink)">${rot}</div><b class="n ${cls}">${v}</b></div>`;
function simulador(a) {
  return `<div class="cart-sim">
    <section class="caixa"><b>Se a cota for a…</b>
      <div class="cart-campos"><label>Preço da cota<input id="sm-preco" class="n" inputmode="decimal" autocomplete="off" value="${U.numero(a.preco)}"></label>
        <label>Ou sobe/cai (%)<input id="sm-pct" class="n" inputmode="text" autocomplete="off" value="0"></label></div>
      <div class="acoes" style="gap:6px">${[-20, -10, -5, 5, 10, 20].map(p => `<button type="button" class="bt peq" data-sm="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('')}</div>
      <div id="sm-r1" aria-live="polite"></div></section>
    <section class="caixa"><b>Se eu comprar mais…</b>
      <div class="cart-campos"><label>Cotas<input id="sm-qtd" class="n" inputmode="decimal" autocomplete="off" value="10"></label>
        <label>Preço que pagaria<input id="sm-compra" class="n" inputmode="decimal" autocomplete="off" value="${U.numero(a.preco)}"></label></div>
      <div id="sm-r2" aria-live="polite"></div></section></div>
    <p class="mut" style="font-size:12px;margin:8px 0 0">Só uma conta: nada é gravado. Não inclui imposto nem taxas. Os proventos por mês são a média dos últimos 12 meses por cota e podem mudar. Não é recomendação de compra ou venda.</p>`;
}
function ligarSimulador(a) {
  const ap = a.custoParcial ? '≈ ' : '', aviso = '<p class="mut" style="margin:10px 0 0;font-size:13px">Digite um número maior que zero.</p>';
  const lerPct = () => U.lerValor($('sm-pct').value.replace('%', '').replace('−', '-'));
  const r1 = () => {
    const p = U.lerValor($('sm-preco').value);
    if (!(p > 0)) return $('sm-r1').innerHTML = aviso;
    const r = K.seCotaFor(a, p);
    $('sm-r1').innerHTML = linhaDe(`Suas ${cotasTxt(a.qtd)} cotas valeriam`, U.dinheiro(r.valor)) + linhaDe('Diferença para hoje', sinal(r.muda), corDe(r.muda))
      + linhaDe(`Ganho/perda sobre os ${ap}${U.dinheiro(a.pagou)} que pagou`, `${sinal(r.ganho)} (${pctDe(r.ganhoPct)})`, corDe(r.ganho))
      + linhaDe('Contando proventos e vendas até hoje', sinal(r.retorno), corDe(r.retorno));
  };
  const r2 = () => {
    const q = U.lerValor($('sm-qtd').value), p = U.lerValor($('sm-compra').value);
    if (!(q > 0 && p > 0)) return $('sm-r2').innerHTML = aviso;
    const r = K.seComprar(a, q, p);
    $('sm-r2').innerHTML = linhaDe('Gastaria', U.dinheiro(r.gasta)) + linhaDe('Ficaria com', `${cotasTxt(r.cotas)} cotas`)
      + linhaDe('Preço médio', `${ap}${U.dinheiro(a.precoMedio)} → ${U.dinheiro(r.precoMedio)}`)
      + linhaDe('Total pago', `${ap}${U.dinheiro(r.pagou)}`)
      + (a.provCota12 ? linhaDe('Proventos por mês, em média', `${U.dinheiro(r.antes)} → ${U.dinheiro(r.porMes)}`, 'entra') : '');
  };
  const doPct = () => { const p = lerPct(); if (isNaN(p)) return; $('sm-preco').value = U.numero(Math.max(0, a.preco * (1 + p / 100))); r1(); };
  $('sm-preco').oninput = () => { const p = U.lerValor($('sm-preco').value); if (p > 0) $('sm-pct').value = ((p / a.preco - 1) * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1}); r1(); };
  $('sm-pct').oninput = doPct;
  document.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { $('sm-pct').value = b.dataset.sm; doPct(); });
  $('sm-qtd').oninput = $('sm-compra').oninput = r2;
  r1(); r2();
}

let parteAberta = 'resumo';
function detalhe(k) {
  const a = K.calcular().lista.find(x => x.chave === k);
  if (!a) return;
  // Renda fixa não tem cotas nem preço médio: mostra tudo junto, como antes
  const podeSimular = a.classe !== 'Renda fixa' && a.ativo && a.pagou > 0 && a.preco > 0 && a.valor != null;
  const partes = a.classe === 'Renda fixa' ? [] : [['resumo', 'Resumo'], ['compras', 'Compras'], ...(podeSimular ? [['ese', 'E se…']] : []), ['tudo', 'Movimentos']];
  const linha = (rot, v, cls = '') => `<div class="item" style="padding:4px 0"><div class="s" style="color:var(--ink)">${rot}</div><b class="n ${cls}">${v}</b></div>`;
  Dlg.abrir({
    titulo: `${ICONE[a.classe] || ''} ${a.cod}`,
    largo: true,
    corpo: `<p class="mut" style="margin:0 0 8px">${esc(a.nome)} · ${esc(a.classe)}${a.onde ? ' · ' + esc(a.onde) : ''}</p>
      ${partes.length > 1 ? `<div class="seg-rolar" style="margin-bottom:10px"><div class="seg" role="group" aria-label="O que mostrar">${partes.map(([p, n]) => `<button type="button" data-parte="${p}">${n}</button>`).join('')}</div></div>` : ''}
      <div data-p="resumo"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 24px">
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
        ${a.incorporado ? linha('Virou outro código', `${U.dataBR(a.incorporado.data)}${a.incorporadoEm ? ' → ' + esc(a.incorporadoEm) + ' (o custo foi junto)' : ''}`) : ''}
        ${a.veioDe ? linha('Antes era', esc(a.veioDe) + ' (o custo veio junto)') : ''}
        ${a.realizado ? linha('Resultado das vendas', `${a.realizado >= 0 ? '+' : ''}${U.dinheiro(a.realizado)}`, a.realizado >= 0 ? 'entra' : 'sai') : ''}
        ${a.base ? linha('Retorno total (preço + proventos + vendas)', `${a.retorno >= 0 ? '+' : ''}${U.dinheiro(a.retorno)}${a.retornoPct != null ? ` (${(a.retornoPct * 100).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%)` : ''}`, a.retorno >= 0 ? 'entra' : 'sai') : ''}
        ${a.prov12 ? linha('Proventos em 12 meses', U.dinheiro(a.prov12), 'entra') : ''}
        ${a.yoc ? linha('Yield on cost (12 meses ÷ pagou)', (a.yoc * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%') : ''}
        ${a.rendAtual ? linha('Rendimento atual (12 meses ÷ vale hoje)', (a.rendAtual * 100).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + '%') : ''}
        ${a.yoc ? linha('Anos para os proventos pagarem o que pagou', (1 / a.yoc).toLocaleString('pt-BR', {maximumFractionDigits: 1})) : ''}
        ${a.ultimoProv ? linha('Último provento', `${U.dataBR(a.ultimoProv.data)} · ${U.dinheiro(a.ultimoProv.valor)}`) : ''}
      </div>
      ${a.custoParcial || a.vendeuSemCusto ? `<p class="mut" style="font-size:12px;margin:6px 0 0">≈ Parte das cotas foi comprada antes de ${U.dataBR(a.movs[0]?.data)} (fora da planilha da B3): o preço médio usa só as compras conhecidas.</p>` : ''}</div>
      ${partes.some(p => p[0] === 'compras') ? `<div data-p="compras">${historico(a)}</div>` : ''}${podeSimular ? `<div data-p="ese">${simulador(a)}</div>` : ''}
      <div data-p="tudo" style="max-height:420px;overflow:auto;border:1px solid var(--line);border-radius:10px;margin-top:10px">
        <table class="tabela" style="font-size:13px"><thead><tr><th>Data</th><th style="text-align:left">Movimento</th><th>Cotas</th><th>Valor</th></tr></thead><tbody>
        ${a.movs.slice().reverse().map(m => `<tr><td>${U.dataBR(m.data)}</td><td style="text-align:left;white-space:normal">${esc(m.mov)}${/inter/i.test(m.inst) ? '' : ' <span class="mut">· ' + esc((m.inst || '').split(' ').slice(0, 2).join(' ')) + '</span>'}</td>
          <td class="n">${PROVENTO[s(m.mov)] ? `<span class="mut">${m.qtd ? m.qtd.toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' cotas' : ''}</span>` : m.qtd ? (m.entra ? '+' : '−') + m.qtd.toLocaleString('pt-BR', {maximumFractionDigits: 2}) : ''}</td>
          <td class="n ${m.valor ? (m.entra ? 'entra' : 'sai') : ''}">${m.valor ? U.dinheiro(m.valor) : ''}</td></tr>`).join('')}
        </tbody></table></div>`,
    aoAbrir(corpo) {
      if (partes.length < 2) return;
      const mostrar = p => {
        parteAberta = p;
        corpo.querySelectorAll('[data-p]').forEach(d => d.hidden = d.dataset.p !== p);
        corpo.querySelectorAll('[data-parte]').forEach(b => b.setAttribute('aria-pressed', b.dataset.parte === p));
      };
      corpo.querySelectorAll('[data-parte]').forEach(b => b.onclick = () => mostrar(b.dataset.parte));
      if (podeSimular) ligarSimulador(a);
      mostrar(partes.some(x => x[0] === parteAberta) ? parteAberta : 'resumo');
    }
  });
}
}
