// Importar extratos do Inter e do Nubank, vários arquivos de uma vez (ou a pasta inteira).
//
// Formatos reconhecidos:
//   Inter, CSV da conta:  "Extrato Conta Corrente" + "Data Lançamento;Histórico;Descrição;Valor;Saldo"
//                          (melhor formato do Inter: traz o saldo de cada linha, para conferir)
//   Inter, OFX da conta:  usado só se não houver CSV do Inter (o OFX vem sem o "Histórico")
//   Nubank, OFX da conta: traz o saldo do fim do mês (LEDGERBAL), para conferir
//   Nubank, CSV da conta: "Data,Valor,Identificador,Descrição"
//   Nubank, CSV da fatura do cartão: "date,title,amount" (gasto positivo)
//
// O que o app faz antes de gravar (e mostra para conferir):
//   - cria as contas Inter/Nubank se não existirem e calcula o saldo inicial pelo próprio arquivo;
//   - pula o que já foi importado (cada linha do banco tem um identificador);
//   - "Pagamento da fatura" vira pagamento do cartão (não é gasto);
//   - saída de uma conta + entrada na outra, mesmo valor, até 2 dias depois = transferência;
//   - confere o saldo do app com o do banco; diferença (rendimento que o extrato não lista) vira "Ajuste de saldo";
//   - adivinha as categorias (pelas regras do perfil e pelo dicionário trazido de outro perfil).
{
const B = window.Bancos = {};
const NOMES = {inter: 'Inter', nubank: 'Nubank'};
const DIAS_CARTAO = {inter: [3, 10], nubank: [8, 15]};   // fechamento e vencimento padrão (dá para mudar em Ajustes)
const TRANSF = /transf|\bpix\b|\bted\b|\bdoc\b|envio de|recebid|enviad/i;
const FATURA = /pagamento (da |de )?fatura|fatura.*cart[aã]o|pagto.*fatura|d[eé]bito autom[aá]tico (do )?cart[aã]o/i;   // "Pagamento Fatura - NOME" (Inter 2026) também
const FATURA_NUBANK = /pagamento efetuado - (nubank|nu pagamentos)/i;   // Inter pagando a fatura do Nubank

// Dinheiro guardado: aplicação e resgate viram transferência para/de um investimento (não é gasto nem entrada)
// Devolve {nome do investimento, classe, sentido: 'aplicar' (sai da conta) | 'resgatar' (volta para a conta)} ou null
function investimento(desc, valor, banco) {
  const d = U.simples(desc);
  const sai = valor < 0;
  let sentido = '';
  if (/^aplicac/.test(d) || /^debito b3/.test(d)) sentido = 'aplicar';
  else if (/^resgate|^credito resgate|^vencimento renda fixa|^credito renda fixa|^credito b3/.test(d)) sentido = 'resgatar';
  if (!sentido || (sentido === 'aplicar') !== sai) return null;
  if (/b3/.test(d)) return {nome: 'Ações (B3)', classe: 'Ações / FIIs', sentido};
  if (banco === 'nubank') return /fundo/.test(d) ? {nome: 'Fundos Nubank', classe: 'Fundos', sentido} : {nome: 'Caixinhas Nubank (RDB)', classe: 'CDB / LCI / LCA', sentido};
  // Porquinho, CDB, LCI/LCA, poupança e fundos juntos: o dinheiro aplicado num volta muitas vezes pelo resgate de outro
  return {nome: 'Renda fixa Inter', classe: 'CDB / LCI / LCA', sentido};
}

// ---------- Ler os arquivos ----------
async function lerTexto(f) {
  const buf = await f.arrayBuffer();
  const utf = new TextDecoder('utf-8').decode(buf);
  return utf.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf;
}
const dataBR = s => { const m = String(s).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const dataOFX = s => /^\d{8}/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : '';
// Divide uma linha de CSV respeitando aspas
function campos(linha, sep) {
  const r = []; let cur = '', aspas = false;
  for (const ch of linha) { if (ch === '"') aspas = !aspas; else if (ch === sep && !aspas) { r.push(cur); cur = ''; } else cur += ch; }
  r.push(cur); return r.map(s => s.trim());
}

// Devolve {banco, formato, tipo: 'conta'|'cartao', linhas:[{data, desc, valor, fitid, saldo?}], pontos:[{data, saldo}], nome}
function reconhecer(nome, txt) {
  const t = txt.replace(/^﻿/, '');
  const linhas = t.split(/\r?\n/);
  // Inter CSV
  const iInter = linhas.findIndex(l => /^Data Lan[cç]amento;Hist/i.test(l.trim()));
  if (iInter >= 0) {
    const out = [], vezes = {};
    linhas.slice(iInter + 1).forEach((l, i) => {
      if (!l.trim()) return;
      const p = l.split(';');
      if (p.length < 5) return;
      const data = dataBR(p[0]), valor = U.lerValor(p[p.length - 2]), saldo = U.lerValor(p[p.length - 1]);
      const hist = p[1].trim(), desc = p.slice(2, -2).join(';').trim();
      if (!data || isNaN(valor)) return;
      // Às vezes o banco tem duas linhas iguais (mesmo dia, valor e saldo): o contador separa as duas
      const chave = `inter-${data}-${U.cent(valor)}-${U.cent(saldo)}`;
      vezes[chave] = (vezes[chave] || 0) + 1;
      out.push({data, valor: U.cent(valor), saldo: U.cent(saldo), desc: desc ? `${hist} - ${desc}` : hist, ordem: -i,
        fitid: vezes[chave] > 1 ? `${chave}-${vezes[chave]}` : chave});
    });
    // O arquivo vem do mais novo para o mais antigo: o saldo do fim de cada dia é o da primeira linha daquele dia
    const pontos = new Map();
    for (const x of out) if (!pontos.has(x.data)) pontos.set(x.data, x.saldo);
    return {nome, banco: 'inter', formato: 'CSV', tipo: 'conta', linhas: out, pontos: [...pontos].map(([data, saldo]) => ({data, saldo})), porLinha: true};
  }
  // OFX
  if (/<OFX>/i.test(t) || /<STMTTRN>/i.test(t)) {
    const campo = (b, n) => (b.match(new RegExp(`<${n}>([^<\\r\\n]*)`, 'i')) || [])[1]?.trim() || '';
    const banco = /NU PAGAMENTOS|<BANKID>0*260\b/i.test(t) ? 'nubank' : /<BANKID>0*77\b|BANCO INTER/i.test(t) ? 'inter' : '';
    const out = [];
    [...t.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)].forEach((m, i) => {
      const b = m[1], data = dataOFX(campo(b, 'DTPOSTED')), valor = U.lerValor(campo(b, 'TRNAMT').replace(',', '.'));
      if (!data || isNaN(valor)) return;
      const desc = [campo(b, 'MEMO'), campo(b, 'NAME')].filter(Boolean).filter((v, k, a) => a.indexOf(v) === k).join(' - ');
      out.push({data, valor: U.cent(valor), desc: desc || (valor < 0 ? 'Saída' : 'Entrada'), ordem: i, fitid: campo(b, 'FITID') ? `${banco}-${campo(b, 'FITID')}` : ''});
    });
    const ini = dataOFX(campo(t, 'DTSTART')), fim = dataOFX(campo(t, 'DTEND'));
    // OFX da fatura do cartão (Nubank manda junto do e-mail da fatura): compras negativas, pagamento recebido fica de fora
    if (/<CCSTMTRS>/i.test(t)) {
      const venc = nome.match(/(20\d{2})-(\d{2})-\d{2}/);
      const fatura = venc ? `${venc[1]}-${venc[2]}` : (fim ? U.somarMes(U.mesDe(fim), 0) : '');
      const linhas = out.filter(x => !/^pagamento (recebido|em)/i.test(x.desc)).map(x => ({...x, fitid: x.fitid.replace(/^(\w+)-/, '$1ofxcartao-')}));
      return {nome, banco, formato: 'OFX da fatura', tipo: 'cartao', fatura, linhas, pontos: []};
    }
    const bal = t.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]*)[\s\S]*?<DTASOF>([^<\r\n]*)/i);
    const pontos = [];
    // Só vale o saldo que é do próprio período (o OFX do Inter traz 0 com a data de hoje)
    if (bal) { const d = dataOFX(bal[2]); if (d && (!ini || d >= ini) && (!fim || d <= fim)) pontos.push({data: d, saldo: U.cent(U.lerValor(bal[1].replace(',', '.')))}); }
    return {nome, banco, formato: 'OFX', tipo: 'conta', linhas: out, pontos, inicio: ini, fim};
  }
  // Nubank CSV da conta
  const cab = U.simples(linhas[0] || '');
  if (/^data,valor,identificador,descri/.test(cab)) {
    const out = [];
    linhas.slice(1).forEach((l, i) => {
      if (!l.trim()) return;
      const [d, v, id, ...resto] = campos(l, ',');
      const data = dataBR(d), valor = parseFloat(v);
      if (!data || isNaN(valor)) return;
      out.push({data, valor: U.cent(valor), desc: resto.join(', ') || 'Sem descrição', ordem: i, fitid: id ? `nubank-${id}` : ''});
    });
    return {nome, banco: 'nubank', formato: 'CSV', tipo: 'conta', linhas: out, pontos: []};
  }
  // Nubank CSV da fatura do cartão
  if (/^date,(category,)?title,amount/.test(cab)) {
    const cols = campos(linhas[0], ',').map(U.simples);
    const iD = cols.indexOf('date'), iT = cols.indexOf('title'), iA = cols.indexOf('amount');
    const venc = (nome.match(/(\d{4})-(\d{2})-\d{2}/) || []);
    const out = [];
    linhas.slice(1).forEach((l, i) => {
      if (!l.trim()) return;
      const c = campos(l, ',');
      const data = /^\d{4}-\d{2}-\d{2}/.test(c[iD]) ? c[iD].slice(0, 10) : dataBR(c[iD]), valor = parseFloat(c[iA]);
      if (!data || isNaN(valor)) return;
      out.push({data, valor: U.cent(-valor), desc: c[iT] || 'Compra', ordem: i, fitid: `nucartao-${data}-${valor}-${U.simples(c[iT])}-${i}`});
    });
    return {nome, banco: 'nubank', formato: 'CSV da fatura', tipo: 'cartao', fatura: venc[1] ? `${venc[1]}-${venc[2]}` : '', linhas: out, pontos: []};
  }
  return {nome, banco: '', linhas: [], pontos: []};
}

// ---------- Montar a importação ----------
// Recebe os arquivos já lidos e devolve tudo o que seria gravado + a conferência, sem gravar nada
function montar(arqs) {
  const avisos = [];
  // OFX do Inter só se não houver CSV do Inter (o CSV é mais completo)
  const temCsvInter = arqs.some(a => a.banco === 'inter' && a.formato === 'CSV');
  const fichasPdf = arqs.filter(a => a.formato === 'PDF da fatura' && a.banco && a.fatura && a.conf);
  const usar = arqs.filter(a => {
    if (a.pulado) { avisos.push(`${esc(a.nome)}: pulado (${a.pulado})`); return false; }
    if (a.formato === 'PDF da fatura' && a.banco && !a.linhas.length && a.conf && (a.conf.total === 0 || a.conf.compras === 0) && a.conf.bate) {
      avisos.push(`${esc(a.nome)}: fatura sem compras (R$ 0,00), nada a importar`); return false;
    }
    if (a.formato === 'PDF da fatura' && (!a.banco || !a.linhas.length)) {
      avisos.push(`${esc(a.nome)}: não encontrei as compras neste PDF${a.texto ? ` <button type="button" class="bt mini" data-copiar="${esc(a.nome)}">📋 Copiar o texto do PDF</button> (para me mandar e eu ensinar o app)` : ''}`);
      return false;
    }
    if (!a.banco) { avisos.push(`${esc(a.nome)}: não reconheci o formato (não é extrato do Inter nem do Nubank)`); return false; }
    if (a.banco === 'inter' && a.formato === 'OFX' && temCsvInter) { avisos.push(`${esc(a.nome)}: ignorado, o CSV do Inter é mais completo`); return false; }
    // A mesma fatura em dois formatos (PDF e OFX/CSV): fica o PDF, que confere com o total
    if (a.tipo === 'cartao' && a.fatura && a.formato !== 'PDF da fatura' && arqs.some(b => b !== a && b.formato === 'PDF da fatura' && b.banco === a.banco && b.fatura === a.fatura && b.linhas.length)) {
      avisos.push(`${esc(a.nome)}: ignorado, a fatura de ${U.nomeMes(a.fatura)} já está no PDF`); return false;
    }
    // Fatura que já entrou no perfil por outro arquivo (outro formato): não entra de novo
    if (a.tipo === 'cartao' && a.fatura && a.linhas.length) {
      const fonte = x => (x.fitid || '').replace(/-.*$/, '');
      const minha = fonte(a.linhas[0]);
      const outra = Calc.lancs().find(l => l.cartao && l.fatura === a.fatura && l.fitid && fonte(l) !== minha && fonte(l).startsWith(a.banco === 'nubank' ? 'nu' : a.banco)
        && /pdf|ofxcartao|nucartao/.test(fonte(l)));
      if (outra) { avisos.push(`${esc(a.nome)}: ignorado, a fatura de ${U.nomeMes(a.fatura)} já foi importada por outro arquivo`); return false; }
    }
    return true;
  });

  const criar = [], alterar = [];              // contas/cartões novos e contas com saldo inicial ajustado
  const contaDe = {}, cartaoDe = {};
  const acharConta = banco => Calc.contas(true).find(c => banco === 'inter' ? /\binter\b/.test(U.simples(c.nome)) : /\bnu(bank)?\b/.test(U.simples(c.nome)));
  for (const banco of new Set(usar.map(a => a.banco))) {
    let c = acharConta(banco);
    if (!c) { c = {id: U.novoId('c'), tipo: 'conta', nome: NOMES[banco], tipoConta: 'corrente', saldoInicial: 0}; criar.push(c); }
    contaDe[banco] = c;
  }
  const contaDoBanco = banco => {
    if (contaDe[banco]) return contaDe[banco];
    let c = acharConta(banco);
    if (!c) { c = {id: U.novoId('c'), tipo: 'conta', nome: NOMES[banco], tipoConta: 'corrente', saldoInicial: 0}; criar.push(c); }
    return (contaDe[banco] = c);
  };
  const invests = {};
  const invest = (nome, classe) => {
    if (invests[nome]) return invests[nome];
    let i = Banco.de('invest').find(x => U.simples(x.nome) === U.simples(nome));
    if (!i) { i = {id: U.novoId('i'), tipo: 'invest', nome, classe, onde: nome.includes('Nubank') ? 'Nubank' : 'Inter', movs: []}; criar.push(i); }
    return (invests[nome] = i);
  };
  const cartao = banco => {
    if (cartaoDe[banco]) return cartaoDe[banco];
    const conta = contaDoBanco(banco);
    let k = Calc.cartoes(true).find(x => x.contaPag === conta.id) || Calc.cartoes(true).find(x => U.simples(x.nome).includes(U.simples(NOMES[banco])));
    if (!k) { k = {id: U.novoId('k'), tipo: 'cartao', nome: `Cartão ${NOMES[banco]}`, fechamento: DIAS_CARTAO[banco][0], vencimento: DIAS_CARTAO[banco][1], limite: 0, contaPag: conta.id}; criar.push(k); }
    return (cartaoDe[banco] = k);
  };

  // Ficha de cada fatura em PDF: fatura anterior e pagamentos que o banco recebeu no período.
  // Serve para ligar cada pagamento do extrato à fatura certa (o banco usa o pagamento primeiro na fatura anterior).
  const fichas = fichasPdf.map(a => {
    const k = cartao(a.banco);
    return {id: `fi-${k.id}-${a.fatura}`, tipo: 'faturainfo', cartao: k.id, fatura: a.fatura, anterior: U.cent(a.conf.anterior || 0),
      totalBanco: a.conf.total ?? null, pagamentos: a.conf.listaPag || []};
  });

  // O que já existe no perfil (para pular repetidos)
  const jaTem = new Set();
  for (const l of Calc.lancs()) { if (l.fitid) jaTem.add(l.fitid); for (const f of l.fitids || []) jaTem.add(f); }

  // Junta as linhas de cada banco em ordem de data, sem repetir (o CSV e o OFX do Nubank do mesmo mês têm os mesmos ids)
  const porBanco = {};
  for (const a of usar) {
    const k = a.banco + '|' + a.tipo;
    porBanco[k] ||= {banco: a.banco, tipo: a.tipo, linhas: new Map(), pontos: new Map(), porLinha: false, arquivos: 0, fatura: a.fatura, pdfs: []};
    const g = porBanco[k];
    g.arquivos++; g.porLinha ||= !!a.porLinha;
    if (a.conf) g.pdfs.push({nome: a.nome, fatura: a.fatura, conf: a.conf});
    a.linhas.forEach((x, i) => { const id = x.fitid || `${a.nome}-${i}`; if (!g.linhas.has(id)) g.linhas.set(id, {...x, fatura: a.fatura}); });
    for (const p of a.pontos) g.pontos.set(p.data, p.saldo);
  }

  const novos = [], resumo = [], corrigir = [];
  // Linha de fatura em PDF que antes foi lida com o sinal trocado (desconto lido como compra):
  // o identificador é igual, só muda o sinal do valor. O lançamento antigo sai e entra o certo.
  const porFitid = new Map(Calc.lancs().filter(l => l.fitid).map(l => [l.fitid, l]));
  const sinalTrocado = f => /pdf-/.test(f || '') ? f.replace(/^(\w+pdf-\d{4}-\d{2}-\d{4}-\d{2}-\d{2})-(-?)(\d+)-/, (t, d, s, n) => `${d}-${s ? '' : '-'}${n}-`) : '';
  for (const g of Object.values(porBanco)) {
    const todas = [...g.linhas.values()].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.ordem - b.ordem);
    const conta = contaDe[g.banco];
    const r = {banco: g.banco, tipo: g.tipo, nome: g.tipo === 'cartao' ? `Cartão ${NOMES[g.banco]}` : conta.nome, arquivos: g.arquivos,
      inicio: todas[0]?.data, fim: todas[todas.length - 1]?.data, total: todas.length, repetidos: 0, novos: 0, pontos: [...g.pontos].sort().map(([data, saldo]) => ({data, saldo})), porLinha: g.porLinha,
      pdfs: g.pdfs.sort((x, y) => x.fatura < y.fatura ? -1 : 1)};
    for (const x of todas) {
      if (x.fitid && jaTem.has(x.fitid)) { r.repetidos++; continue; }
      const antigo = porFitid.get(sinalTrocado(x.fitid));
      if (antigo && !corrigir.some(c => c.antigo === antigo)) corrigir.push({antigo, fitid: x.fitid});
      const l = {id: U.novoId('l'), tipo: 'lanc', data: x.data, desc: x.desc, valor: Math.abs(x.valor), fitid: x.fitid, _banco: g.banco};
      if (g.tipo === 'cartao') {
        const k = cartao(g.banco);
        Object.assign(l, {natureza: x.valor < 0 ? 'despesa' : 'receita', cartao: k.id, fatura: x.fatura || U.faturaDe(x.data, k)});
      } else if (x.valor < 0 && g.banco === 'inter' && FATURA_NUBANK.test(x.desc)) {
        Object.assign(l, {natureza: 'fatura', conta: conta.id, cartao: cartao('nubank').id, fatura: U.mesDe(x.data)});
      } else if (x.valor < 0 && FATURA.test(x.desc)) {
        Object.assign(l, {natureza: 'fatura', conta: conta.id, cartao: cartao(g.banco).id, fatura: U.mesDe(x.data)});
      } else if (investimento(x.desc, x.valor, g.banco)) {
        const inv = investimento(x.desc, x.valor, g.banco), i = invest(inv.nome, inv.classe);
        Object.assign(l, {natureza: 'transf', invest: i.id, ...(inv.sentido === 'aplicar' ? {conta: conta.id} : {destino: conta.id})});
      } else Object.assign(l, {natureza: x.valor < 0 ? 'despesa' : 'receita', conta: conta.id, pago: true});
      novos.push(l); r.novos++;
    }
    // Saldo inicial: só para conta que ainda não tem lançamentos no perfil
    if (g.tipo === 'conta' && !Calc.lancs().some(l => l.conta === conta.id || l.destino === conta.id) && todas.length + r.pontos.length) {
      let ini = null;
      if (g.porLinha && todas.length) ini = U.cent(todas[0].saldo - todas[0].valor);
      else if (r.pontos.length) {
        const p = r.pontos[0];
        ini = U.cent(p.saldo - todas.filter(x => x.data <= p.data).reduce((t, x) => t + x.valor, 0));
      }
      if (ini !== null && ini !== (+conta.saldoInicial || 0)) {
        if (criar.includes(conta)) conta.saldoInicial = ini;
        else { alterar.push({antes: U.copia(conta), depois: {...conta, saldoInicial: ini}}); }
        r.saldoInicial = ini;
      }
    }
    resumo.push(r);
  }

  // Transferências entre as suas contas: saída num banco + entrada no outro, mesmo valor, até 2 dias depois
  const candidatos = [...novos, ...Calc.lancs().filter(l => l.fitid && !l.cartao)].filter(l => (l.natureza === 'despesa' || l.natureza === 'receita') && l.conta && TRANSF.test(l.desc));
  const entradas = candidatos.filter(l => l.natureza === 'receita');
  const usados = new Set(), pares = [];
  for (const s of candidatos.filter(l => l.natureza === 'despesa').sort((a, b) => a.data < b.data ? -1 : 1)) {
    const e = entradas.find(e => !usados.has(e.id) && e.conta !== s.conta && Math.abs(e.valor - s.valor) < .005 && e.data >= s.data && U.diasEntre(s.data, e.data) <= 2);
    if (e && (novos.includes(s) || novos.includes(e))) { usados.add(e.id); pares.push([s, e]); }
  }

  // Conferência do saldo com o banco (contando o que já existe + o que vai entrar)
  for (const r of resumo.filter(r => r.tipo === 'conta')) {
    const conta = contaDe[r.banco];
    const saldoIni = r.saldoInicial ?? (+conta.saldoInicial || 0);
    const movs = [...Calc.lancs(), ...novos].map(l => [l.data, Calc.efeito(l, conta.id, false)]).filter(m => m[1]).sort((a, b) => a[0] < b[0] ? -1 : 1);
    let i = 0, s = saldoIni, acum = 0;
    r.diferencas = []; r.ajustes = [];
    for (const p of r.pontos) {
      while (i < movs.length && movs[i][0] <= p.data) s += movs[i++][1];
      const dif = U.cent(p.saldo - (s + acum));
      if (Math.abs(dif) >= .01) {
        r.diferencas.push({data: p.data, app: U.cent(s + acum), banco: p.saldo, dif});
        r.ajustes.push({id: U.novoId('l'), tipo: 'lanc', natureza: dif > 0 ? 'receita' : 'despesa', data: p.data, valor: Math.abs(dif), conta: conta.id, pago: true,
          desc: 'Ajuste de saldo (rendimento não listado no extrato)', fitid: `ajuste-${r.banco}-${p.data}`});
        acum = U.cent(acum + dif);
      }
    }
    // Ajuste que já foi criado numa importação anterior não se repete
    r.ajustes = r.ajustes.filter(a => !jaTem.has(a.fitid));
  }
  // Compras do cartão que você já tinha lançado à mão (ou que se repetem todo mês) e que agora vêm do banco:
  // mesmo cartão e mesma fatura (ou a vizinha). Valor igual e data perto = "certeza" (já vem marcado);
  // nome parecido com valor diferente = "talvez" (vem desmarcado). Cada linha do banco junta com uma só.
  const iguais = [];
  // Também nas contas: o que você lançou à mão (ou que se repete todo mês, "a receber"/"a pagar") junta com a linha do extrato.
  // Assim o extrato só confere e grava a descrição oficial do banco; o nome, a categoria e a repetição ficam os seus.
  const manuais = Calc.lancs().filter(l => !l.fitid && !(l.fitids || []).length && !l.prevista && (l.natureza === 'despesa' || l.natureza === 'receita'));
  if (manuais.length) {
    const palavra = s => U.simples(Bancos._limpar(s || '')).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length >= 3);
    const usados = new Set();
    const doBanco = novos.filter(l => (l.cartao || l.conta) && (l.natureza === 'despesa' || l.natureza === 'receita'));
    const meses = f => +f.slice(0, 4) * 12 + +f.slice(5, 7);
    const mesmoLugar = (m, n) => n.cartao ? m.cartao === n.cartao && m.fatura && n.fatura && Math.abs(meses(m.fatura) - meses(n.fatura)) <= 1
      : !m.cartao && m.conta === n.conta;
    const nomeParecido = (m, n) => { const pn = palavra(`${n.desc} ${Regras.achar(n.desc, n.natureza, n)?.nome || ''}`);
      return palavra(`${m.nome || ''} ${m.desc}`).some(w => pn.some(x => x.startsWith(w) || w.startsWith(x))); };
    const tenta = (forte) => {
      for (const n of doBanco) {
        if (iguais.some(p => p.banco === n)) continue;
        const cands = manuais.filter(m => !usados.has(m.id) && m.natureza === n.natureza && mesmoLugar(m, n))
          .filter(m => Math.abs(U.diasEntre(m.data, n.data)) <= (forte ? 5 : n.cartao ? 20 : 10))
          // Certeza: valor igual (na conta, também o nome parecido). Talvez: nome parecido (valor pode ter mudado)
          .filter(m => forte ? Math.abs(m.valor - n.valor) < .01 && (n.cartao || nomeParecido(m, n)) : nomeParecido(m, n))
          .sort((a, b) => (n.cartao ? (a.fatura === n.fatura ? 0 : 1) - (b.fatura === n.fatura ? 0 : 1) : 0)
            || Math.abs(a.valor - n.valor) - Math.abs(b.valor - n.valor) || Math.abs(U.diasEntre(a.data, n.data)) - Math.abs(U.diasEntre(b.data, n.data)));
        if (cands[0]) { usados.add(cands[0].id); iguais.push({banco: n, meu: cands[0], certeza: forte || (!n.cartao && Math.abs(U.diasEntre(cands[0].data, n.data)) <= 5)}); }
      }
    };
    tenta(true); tenta(false);
  }
  // Lançado à mão numa fatura que veio inteira do banco (PDF), mas que não está nela
  const faturasDoPdf = new Set(usar.filter(x => x.formato === 'PDF da fatura' && x.fatura).map(x => `${x.banco}|${x.fatura}`));
  const bancoDoCartao = id => Object.keys(cartaoDe).find(b => cartaoDe[b].id === id);
  const sobrando = manuais.filter(m => m.cartao && !iguais.some(p => p.meu === m) && faturasDoPdf.has(`${bancoDoCartao(m.cartao)}|${m.fatura}`));
  return {avisos, criar, alterar, novos, pares, resumo, iguais, sobrando, fichas, corrigir};
}

// Chave para agrupar descrições parecidas na tela de categorias.
// O começo padrão do banco ("Compra no débito - Compra no estabelecimento", "Pix recebido"…) não conta:
// o que separa os grupos é o nome da loja ou da pessoa que vem depois (as 3 primeiras palavras).
// Proventos e cashback ficam num grupo só, qualquer que seja o resto.
const COMECOS = [
  'compra no debito compra no estabelecimento', 'compra no debito via nupay', 'compra no debito', 'compra no credito', 'compra no estabelecimento',
  'transferencia enviada pelo pix', 'transferencia recebida pelo pix', 'transferencia enviada', 'transferencia recebida',
  'pix recebido', 'pix enviado', 'pagamento de boleto efetuado', 'pagamento efetuado', 'pagamento de convenio', 'pagamento de titulo',
  'compra de giftcard', 'debito automatico', 'boleto recebido', 'doc recebido', 'reembolso recebido pelo pix', 'estorno'
];
const INTEIROS = ['credito evento b', 'transferencia de saldo nuinvest', 'cashback'];
// Tira da descrição o que não diz quem é: parcela, "Antecipada", "Desconto antecipação",
// " - NuPay" e o código da maquininha antes do * ("Pg *", "Ebn*", "Mlp*", "EC*"…)
function limpar(desc) {
  return String(desc || '')
    .replace(/\s*-?\s*parcela\s*\d+\s*(\/|de)\s*\d+/gi, '')
    .replace(/\s+-\s+\d{1,2}\/\d{1,2}\b/g, '')
    .replace(/^\s*antecipada\s*-\s*/i, '')
    .replace(/^\s*desconto antecipa\S*\s*/i, '')
    .replace(/\s*-\s*nupay\b/i, '')
    .replace(/(^|[\s-])[a-z]{1,4}\s?\*\s*/gi, '$1')
    .replace(/\s+/g, ' ').trim() || String(desc || '');
}
function chaveGrupo(desc) {
  desc = limpar(desc);
  const p = U.simples(desc).replace(/[^a-z\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  const inteiro = INTEIROS.find(c => p.startsWith(c));
  if (inteiro) return inteiro;
  const comeco = COMECOS.find(c => p === c || p.startsWith(c + ' ')) || '';
  const resto = p.slice(comeco.length).trim().split(' ').filter(Boolean);
  return comeco + ' | ' + resto.slice(0, comeco ? 3 : 4).join(' ');
}

// ---------- A janela ----------
B.abrir = function () {
  let analise = null, arquivos = [];
  Dlg.abrir({
    titulo: '🏦 Importar extratos e faturas (Inter e Nubank)',
    largo: true,
    textoSalvar: 'Importar',
    corpo: `<div style="display:grid;gap:12px">
      <p style="margin:0">Perfil: <b>📒 ${esc(Banco.nomePerfil())}</b>. Escolha vários arquivos de uma vez (ou a pasta inteira).
        Inter: <b>CSV</b> (traz o saldo de cada linha). Nubank: <b>OFX</b> (traz o saldo do fim do mês).
        Faturas do cartão: <b>PDF</b> (Inter e Nubank; se tiver senha, o app pergunta).</p>
      <div class="acoes">
        <label class="bt forte">📄 Escolher arquivos<input id="bx-arq" type="file" accept=".csv,.ofx,.pdf,.CSV,.OFX,.PDF" multiple hidden></label>
        <label class="bt">📁 Escolher pasta<input id="bx-pasta" type="file" webkitdirectory multiple hidden></label>
        <button type="button" class="bt" id="bx-outro" title="Para extrato de outro banco, um arquivo por vez">Outro banco…</button>
      </div>
      <div id="bx-res"><p class="mut" style="margin:0">Nada é gravado antes de você conferir.</p></div>
    </div>`,
    aoAbrir() {
      const ler = async lista => {
        arquivos = [...lista].filter(f => /\.(csv|ofx|pdf)$/i.test(f.name));
        $('bx-res').innerHTML = `<p class="mut">Lendo ${arquivos.length} arquivos…</p>`;
        $('dlg-erro').textContent = '';
        try {
          const lidos = [], memoria = {};
          if (arquivos.some(f => /\.pdf$/i.test(f.name))) await Faturas.carregar();
          let n = 0;
          for (const f of arquivos) {
            $('bx-res').innerHTML = `<p class="mut">Lendo ${++n} de ${arquivos.length}: ${esc(f.name)}…</p>`;
            if (/\.pdf$/i.test(f.name)) {
              const r = await Faturas.lerArquivo(f, Faturas.pedirSenha, memoria);
              r.nome = f.webkitRelativePath || f.name;
              lidos.push(r);
            } else lidos.push(reconhecer(f.webkitRelativePath || f.name, await lerTexto(f)));
          }
          if (!lidos.length) throw new Error('nenhum arquivo .csv, .ofx ou .pdf');
          analise = montar(lidos);
          desenhar(analise, lidos);
          // Um arquivo .txt com o texto de todos os PDFs (para ajustar o leitor num formato novo)
          if ($('bx-texto')) $('bx-texto').onclick = () => {
            const txt = lidos.filter(l => l.texto).map(l => `===== ${l.nome} | fatura ${l.fatura || '?'} | compras ${l.conf?.compras ?? '?'} | total ${l.conf?.total ?? '?'} | ${l.conf?.bate ? 'BATE' : 'NAO BATE'} =====\n${l.texto}`).join('\n\n');
            U.baixar(`texto-faturas-${U.hoje()}.txt`, txt, 'text/plain;charset=utf-8');
          };
          // Copiar o texto de um PDF que o app não entendeu (para ensinar um formato novo)
          document.querySelectorAll('[data-copiar]').forEach(b => b.onclick = async () => {
            const x = lidos.find(l => l.nome === b.dataset.copiar);
            try { await navigator.clipboard.writeText(x.texto); U.toast('Texto copiado'); } catch { U.baixar(`${x.nome}.txt`, x.texto, 'text/plain'); }
          });
        } catch (e) { analise = null; $('bx-res').innerHTML = ''; $('dlg-erro').textContent = 'Não consegui ler: ' + e.message; }
      };
      $('bx-arq').onchange = e => ler(e.target.files);
      $('bx-pasta').onchange = e => ler(e.target.files);
      $('bx-outro').onclick = () => Importar.extrato();
    },
    salvar: async () => {
      if (!analise) throw new Error('Escolha os arquivos do banco');
      await gravar(analise);
    }
  });
};

// Mostra o resultado para conferir
function desenhar(a, lidos) {
  const box = $('bx-res');
  const grupos = new Map();
  const naoCat = new Set([...a.pares.flat(), ...a.iguais.map(p => p.banco)]);
  for (const l of a.novos) {
    if (l.natureza !== 'despesa' && l.natureza !== 'receita') continue;
    if (naoCat.has(l)) continue;
    const k = chaveGrupo(l.desc) + '|' + l.natureza;
    if (!grupos.has(k)) grupos.set(k, {desc: l.desc, natureza: l.natureza, lancs: [], total: 0});
    const g = grupos.get(k); g.lancs.push(l); g.total = U.cent(g.total + l.valor);
  }
  a.grupos = [...grupos.values()].sort((x, y) => y.lancs.length - x.lancs.length || y.total - x.total);
  // Regra já criada (nome legível + categoria) vale primeiro; senão o app adivinha a categoria
  for (const g of a.grupos) {
    g.regra = Regras.achar(g.desc, g.natureza);
    g.nome = g.regra?.nome || '';
    g.cat = (g.regra?.cat && Banco.pegar(g.regra.cat) ? g.regra.cat : '') || Calc.adivinharCategoria(g.desc, g.natureza) || Importar.pista(g.desc, g.natureza);
  }
  const semCat = a.grupos.filter(g => !g.cat).length;
  const opcoes = (nat, sel) => `<option value="">— sem categoria —</option>` + Calc.categorias(nat).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('');
  const ajustes = a.resumo.flatMap(r => r.ajustes || []);
  const totAj = U.cent(ajustes.reduce((t, x) => t + (x.natureza === 'receita' ? x.valor : -x.valor), 0));
  const porBanco = b => a.resumo.filter(r => r.banco === b);

  box.innerHTML = `
    ${lidos.some(l => l.texto) ? `<div class="acoes"><button type="button" class="bt mini" id="bx-texto" title="Para mandar ao Claude ajustar o leitor de faturas">📄 Salvar o texto dos PDFs (.txt)</button></div>` : ''}
    ${a.avisos.length ? `<div class="caixa-sub" style="border-color:var(--perto);font-size:14px">${a.avisos.map(x => `<div>⚠️ ${x}</div>`).join('')}</div>` : ''}
    <div><b>Contas</b> <span class="mut" style="font-size:13px">(${lidos.length} arquivos)</span>
    ${a.resumo.map(r => {
      const cor = Calc.corDe({nome: r.nome});
      const ruins = r.pdfs.filter(p => !p.conf.bate);
      const conf = r.tipo === 'cartao' ? (!r.pdfs.length ? '' : !ruins.length ? `<span class="pill ok">✓ ${r.pdfs.length} faturas: a soma das compras bate com o total do banco</span>`
          : `<span class="pill perto" style="white-space:normal;height:auto;padding:3px 8px">⚠ ${ruins.length} de ${r.pdfs.length} faturas não batem com o total: ${ruins.map(p => `${U.nomeMes(p.fatura)} (compras ${U.dinheiro(p.conf.compras)}, total ${p.conf.total === null ? '?' : U.dinheiro(p.conf.total)}) <button type="button" class="bt mini" data-copiar="${esc(p.nome)}" title="Copiar o texto deste PDF para mandar ao Claude">📋</button>`).join('; ')}</span>`)
        : !r.pontos.length ? '<span class="pill">sem saldo no arquivo para conferir</span>'
        : !r.diferencas.length ? `<span class="pill ok">✓ saldo bate com o banco (${r.pontos.length} ${r.porLinha ? 'dias' : 'meses'} conferidos)</span>`
        : `<span class="pill perto">⚠ ${r.diferencas.length} de ${r.pontos.length} ${r.porLinha ? 'dias' : 'meses'} diferentes</span>`;
      return `<div class="item"><div><div class="t" style="--cor:${cor || 'transparent'}"><span class="ponto"></span> ${esc(r.nome)} <span class="mut" style="font-weight:500;font-size:13px">${r.arquivos} arquivo(s)</span></div>
        <div class="s">${r.pdfs.length ? `faturas de ${U.nomeMes(r.pdfs[0].fatura)} a ${U.nomeMes(r.pdfs[r.pdfs.length - 1].fatura)} · ` : r.inicio ? `${U.dataBR(r.inicio)} a ${U.dataBR(r.fim)} · ` : ''}<b style="color:var(--ink)">${r.novos} novos</b>${r.repetidos ? ` · ${r.repetidos} já importados (pulados)` : ''}${r.saldoInicial !== undefined ? ` · saldo inicial ${U.dinheiro(r.saldoInicial)}` : ''}</div>
        <div class="s" style="margin-top:4px">${conf}</div>
        ${r.diferencas?.length ? `<div class="s" style="margin-top:4px">Primeira diferença em ${U.dataBR(r.diferencas[0].data)}: app ${U.dinheiro(r.diferencas[0].app)}, banco ${U.dinheiro(r.diferencas[0].banco)}</div>` : ''}
      </div><div></div></div>`;
    }).join('')}
    </div>
    ${a.pares.length ? `<label class="check"><input type="checkbox" id="bx-pares" checked> 🔁 Juntar ${a.pares.length} transferências entre as suas contas
      <span class="mut" style="font-weight:500;font-size:13px">(saída de uma + entrada na outra: não conta como gasto nem entrada)</span></label>` : ''}
    ${ajustes.length ? `<label class="check"><input type="checkbox" id="bx-ajustes" checked> ⚖️ Criar ${ajustes.length} ajustes de saldo (total ${U.dinheiro(totAj)})
      <span class="mut" style="font-weight:500;font-size:13px">para o saldo do app bater com o do banco (rendimentos que o extrato não lista)</span></label>` : ''}
    ${a.novos.some(l => l.invest) ? `<p class="mut" style="margin:0;font-size:13px">🐷 ${a.novos.filter(l => l.invest && l.conta).length} aplicações e ${a.novos.filter(l => l.invest && l.destino).length} resgates viram dinheiro guardado em investimentos
      (${[...new Set(a.novos.filter(l => l.invest).map(l => (Banco.pegar(l.invest) || a.criar.find(c => c.id === l.invest))?.nome))].map(esc).join(', ')}): não contam como gasto nem entrada. Aparecem em Metas → Investimentos.</p>` : ''}
    ${a.corrigir.length ? `<p style="margin:0;font-size:14px">🔧 <b>${a.corrigir.length} correções</b>: ${a.corrigir.length === 1 ? 'um lançamento lido' : 'lançamentos lidos'} com o sinal trocado numa versão anterior
      (ex.: “${esc(a.corrigir[0].antigo.desc)}” entrou como compra, mas é desconto). O errado sai e entra o certo, com a mesma categoria.</p>` : ''}
    ${a.iguais.length ? `<div><b>🔁 Parecem iguais ao que você já lançou</b> <span class="mut" style="font-size:13px">(${a.iguais.length}: marcados = juntar num só, com o seu nome e categoria)</span>
      <div class="previa" style="margin-top:6px"><table class="tabela"><thead><tr><th></th><th>Você lançou</th><th>Veio do banco</th></tr></thead><tbody>
      ${a.iguais.map((p, i) => `<tr><td><input type="checkbox" data-igual="${i}"${p.certeza ? ' checked' : ''} aria-label="Juntar"></td>
        <td style="text-align:left;white-space:normal">${esc(Regras.titulo(p.meu))}<br><span class="mut" style="font-size:12px">${U.dataBR(p.meu.data)} · <b class="n">${U.dinheiro(p.meu.valor)}</b>${p.meu.fatura ? ' · fatura ' + U.nomeMes(p.meu.fatura, 'ano') : ''}${p.meu.rec ? ' · 🔁' : ''}</span></td>
        <td style="text-align:left;white-space:normal">${esc(p.banco.desc)}<br><span class="mut" style="font-size:12px">${U.dataBR(p.banco.data)} · <b class="n"${Math.abs(p.banco.valor - p.meu.valor) >= .01 ? ' style="color:var(--passou)"' : ''}>${U.dinheiro(p.banco.valor)}</b>${p.banco.fatura ? ' · fatura ' + U.nomeMes(p.banco.fatura, 'ano') : ''}</span></td></tr>`).join('')}
      </tbody></table></div>
      <p class="mut" style="margin:4px 0 0;font-size:13px">Desmarcado = entram os dois. Ao juntar, fica o valor e a data do banco.</p></div>` : ''}
    ${a.sobrando.length ? `<div class="caixa-sub" style="border-color:var(--perto);font-size:14px;gap:2px"><div>❓ Você lançou, mas <b>não está na fatura do banco</b> (confira e apague se estiver repetido):</div>
      ${a.sobrando.map(m => `<div>${esc(Regras.titulo(m))} · ${U.dataBR(m.data)} · <b class="n">${U.dinheiro(m.valor)}</b> · fatura ${U.nomeMes(m.fatura, 'ano')}</div>`).join('')}</div>` : ''}
    ${a.novos.some(l => l.natureza === 'fatura') ? `<p class="mut" style="margin:0;font-size:13px">💳 ${a.novos.filter(l => l.natureza === 'fatura').length} pagamentos de fatura viram pagamento do cartão (não contam como gasto).</p>` : ''}
    ${a.grupos.length ? `<div><b>Categorias</b> <span class="mut" style="font-size:13px">(${a.grupos.length} descrições${semCat ? `, ${semCat} sem categoria (em amarelo)` : ''})</span>
      <p class="mut" style="margin:4px 0 0;font-size:13px">🏷️ Escreva um nome para ver “Mercado Dia” em vez de “Compra no débito - MERCADO DIA 123”. O app guarda uma regra e usa o nome nas próximas importações (dá para mudar em Ajustes → Nomes e regras).</p>
      <div class="previa" style="margin-top:6px"><table class="tabela"><thead><tr><th>Descrição do banco</th><th>Nome (opcional)</th><th>Vezes</th><th>Total</th><th>Categoria</th></tr></thead><tbody>
      ${a.grupos.map((g, i) => `<tr${g.cat ? '' : ' style="background:light-dark(#fff7e0,#33290c)"'}><td>${esc(g.desc)}</td>
        <td><input data-bn="${i}" value="${esc(g.nome)}" placeholder="como quer ver" aria-label="Nome" autocomplete="off" style="min-width:140px;height:36px"></td><td>${g.lancs.length}</td>
        <td class="n ${g.natureza === 'receita' ? 'entra' : ''}">${g.natureza === 'receita' ? '+' : '−'}${U.dinheiro(g.total)}</td>
        <td><select data-bg="${i}" aria-label="Categoria" style="min-width:170px">${opcoes(g.natureza, g.cat)}</select></td></tr>`).join('')}
      </tbody></table></div></div>` : ''}
    ${!a.novos.length && !ajustes.length ? '<p class="vazio">Nada novo para importar: tudo já está no perfil.</p>' : ''}`;
  $('dlg-salvar').textContent = a.novos.length || !a.fichas.length ? `Importar ${a.novos.length} lançamentos` : `Gravar ${a.fichas.length} faturas (pagamentos)`;
}

async function gravar(a) {
  document.querySelectorAll('[data-bg]').forEach(s => { a.grupos[+s.dataset.bg].cat = s.value; });
  document.querySelectorAll('[data-bn]').forEach(s => { a.grupos[+s.dataset.bn].nome = s.value.trim(); });
  // Nome escrito: vira regra (nova ou atualizada) para as próximas importações
  const regras = [], regrasAntes = [];
  for (const g of a.grupos) {
    for (const l of g.lancs) { l.cat = g.cat; if (g.nome) l.nome = g.nome; }
    if (!g.nome || (g.regra && g.regra.nome === g.nome && g.regra.cat === g.cat)) continue;
    const chave = g.regra?.chave || Regras.chave(g.desc);
    if (chave.length < 3 || regras.some(r => r.chave === chave && r.natureza === g.natureza)) continue;
    if (g.regra) regrasAntes.push(U.copia(g.regra));
    regras.push({...(g.regra || {id: U.novoId('g'), tipo: 'regra'}), chave, natureza: g.natureza, nome: g.nome, cat: g.cat});
  }
  // Regras com dia/valor (ex.: Flash - ADTO e Flash - PGTO): valem lançamento por lançamento e ganham do nome do grupo
  for (const g of a.grupos) for (const l of g.lancs) {
    const rc = Regras.achar(l.desc, l.natureza, l);
    if (rc && Regras.temCondicao(rc)) { if (rc.nome) l.nome = rc.nome; if (rc.cat && Banco.pegar(rc.cat)) l.cat = rc.cat; }
  }
  // Transferências e investimentos (vencimento de renda fixa, aplicação…): ganham o nome da regra de transferência
  for (const l of a.novos) if (l.natureza === 'transf' && !l.nome) { const r = Regras.achar(l.desc, 'transf', l); if (r?.nome) l.nome = r.nome; }
  // Regra nova também vale para os outros grupos desta importação que não ganharam nome
  if (regras.length) for (const g of a.grupos) {
    if (g.nome) continue;
    const r = regras.filter(r => r.natureza === g.natureza && Regras.casa(r, {desc: g.desc, natureza: g.natureza})).sort((x, y) => y.chave.length - x.chave.length)[0];
    if (r) for (const l of g.lancs) { l.nome = r.nome; if (!l.cat && r.cat) l.cat = r.cat; }
  }
  const juntar = $('bx-pares')?.checked, comAjustes = $('bx-ajustes')?.checked;
  let novos = a.novos.slice();
  // Correção de sinal: o novo herda o nome e a categoria do antigo (se a categoria servir), e o antigo sai
  for (const {antigo: v, fitid} of a.corrigir) {
    const n = novos.find(x => x.fitid === fitid);
    if (n) { if (v.nome && !n.nome) n.nome = v.nome; if (v.cat && Banco.pegar(v.cat)?.natureza === n.natureza) n.cat = v.cat; }
  }
  // Juntar com o que você já tinha lançado: o seu lançamento fica (nome, categoria, repetição) e ganha os dados do banco
  const juntarIguais = [];
  document.querySelectorAll('[data-igual]').forEach(c => { if (c.checked) juntarIguais.push(a.iguais[+c.dataset.igual]); });
  const iguaisAntes = [], iguaisDepois = [];
  for (const p of juntarIguais) {
    novos = novos.filter(x => x !== p.banco);
    iguaisAntes.push(U.copia(p.meu));
    const nome = p.meu.nome || (p.meu.desc && U.simples(p.meu.desc) !== U.simples(p.banco.desc) ? p.meu.desc : '');
    const d = {...p.meu, desc: p.banco.desc, data: p.banco.data, valor: p.banco.valor, fitid: p.banco.fitid};
    if (p.banco.cartao) d.fatura = p.banco.fatura; else d.pago = true;   // na conta: o banco confirma que pagou/recebeu
    if (nome) d.nome = nome;
    if (!d.cat) d.cat = p.banco.cat || '';
    iguaisDepois.push(d);
  }
  // Desmarcados: entram como compra nova, com a categoria adivinhada
  for (const p of a.iguais) if (!juntarIguais.includes(p) && !p.banco.cat) p.banco.cat = Calc.adivinharCategoria(p.banco.desc, p.banco.natureza) || Importar.pista(p.banco.desc, p.banco.natureza);
  const apagar = [], voltar = [];
  // Rendimentos: categoria dos ajustes
  const rend = Calc.categorias('receita').find(c => U.simples(c.nome) === 'rendimentos');
  const ajustes = comAjustes ? a.resumo.flatMap(r => r.ajustes || []).map(x => ({...x, cat: x.natureza === 'receita' ? (rend?.id || '') : (Calc.categorias('despesa').find(c => U.simples(c.nome) === 'outros gastos')?.id || '')})) : [];
  if (juntar) {
    const nomeConta = id => Banco.pegar(id)?.nome || a.criar.find(c => c.id === id)?.nome || '';
    for (const [s, e] of a.pares) {
      for (const l of [s, e]) {
        if (novos.includes(l)) novos = novos.filter(x => x !== l);
        else { apagar.push(l.id); voltar.push(U.copia(l)); }
      }
      novos.push({id: U.novoId('l'), tipo: 'lanc', natureza: 'transf', data: s.data, valor: s.valor, conta: s.conta, destino: e.conta,
        desc: `Transferência ${nomeConta(s.conta)} → ${nomeConta(e.conta)}`, obs: `${s.desc} / ${e.desc}`, fitids: [s.fitid, e.fitid].filter(Boolean)});
    }
  }
  novos = novos.map(({_banco, ...l}) => l);
  if (iguaisDepois.length) { await Banco.salvar(iguaisDepois); voltar.push(...iguaisAntes); }
  await Banco.salvar([...a.criar, ...a.alterar.map(x => x.depois)]);
  await Banco.salvar([...novos, ...ajustes]);
  if (regras.length) await Banco.salvar(regras);
  const fichasAntes = a.fichas.map(f => Banco.pegar(f.id)).filter(Boolean).map(U.copia);
  if (a.fichas.length) await Banco.salvar(a.fichas);
  await Banco.apagar(apagar);
  if (a.corrigir.length) { await Banco.apagar(a.corrigir.map(c => c.antigo.id)); voltar.push(...a.corrigir.map(c => U.copia(c.antigo))); }
  // Acertar as faturas: parcelas que ainda vão vir (pela última fatura em PDF) e cada pagamento na fatura certa
  const desfazerAcertos = await Cartoes.aplicarAcertos();
  const ids = [...a.criar, ...novos, ...ajustes, ...regras.filter(r => !regrasAntes.some(x => x.id === r.id))].map(x => x.id);
  const nTr = novos.filter(l => l.natureza === 'transf').length;
  U.toast(`Importados ${novos.length - nTr} lançamentos${nTr ? `, ${nTr} transferências` : ''}${regras.length ? `, ${regras.length} regras de nome` : ''}${iguaisDepois.length ? `, ${iguaisDepois.length} juntados com o que você lançou` : ''}${ajustes.length ? `, ${ajustes.length} ajustes de saldo` : ''}`,
    async () => { await desfazerAcertos(); await Banco.apagar([...ids, ...a.fichas.filter(f => !fichasAntes.some(x => x.id === f.id)).map(f => f.id)]); if (fichasAntes.length) await Banco.salvar(fichasAntes); await Banco.salvar([...voltar, ...a.alterar.map(x => x.antes), ...regrasAntes]); });
}

// Para testes
B._reconhecer = reconhecer;
B._montar = montar;
B._chave = chaveGrupo;
B._limpar = limpar;
}
