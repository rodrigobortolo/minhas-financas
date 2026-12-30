// As contas do app: saldos, mês, faturas, orçamento, metas, investimentos e o que vence.
// Este arquivo só calcula: não desenha nada e não grava nada (quem grava é quem chama).
//
// Como cada lançamento ("lanc") é guardado:
//   natureza: 'despesa' | 'receita' | 'transf' (de uma conta para outra) | 'fatura' (pagamento de fatura)
//   data, desc, valor (sempre positivo), cat (categoria), conta OU cartao, fatura ("AAAA-MM", só no cartão)
//   pago (despesa/receita em conta: já saiu/entrou do banco?), parc {n, de, grupo}, rec (id da recorrente)
//   destino (transf: conta que recebe), invest (transf ligada a um investimento)
{
const C = window.Calc = {
  lancs: () => Banco.de('lanc'),
  contas: (todas) => Banco.de('conta').filter(c => todas || !c.arquivada).sort((a, b) => a.nome.localeCompare(b.nome)),
  cartoes: (todos) => Banco.de('cartao').filter(c => todos || !c.arquivado).sort((a, b) => a.nome.localeCompare(b.nome)),
  categorias(natureza) {
    return Banco.de('categoria').filter(c => !natureza || c.natureza === natureza)
      .sort((a, b) => (a.natureza > b.natureza ? 1 : a.natureza < b.natureza ? -1 : 0) || a.nome.localeCompare(b.nome));
  },
  cat: id => Banco.pegar(id) || {nome: 'Sem categoria', icone: '❔'},

  // Em que mês o lançamento "conta": no cartão é o mês da fatura (quando o dinheiro sai de verdade)
  mesRef: l => l.cartao && l.fatura ? l.fatura : U.mesDe(l.data),

  // ---------- O mês ----------
  // Entradas, saídas e sobra de um mês. Transferências e pagamento de fatura não contam
  // (o dinheiro só mudou de lugar; os gastos do cartão já contam um por um).
  // O lançamento é desta conta? (conta, destino de transferência, ou compra num cartão pago por ela)
  // Sem conta escolhida, tudo pertence.
  pertence(l, contaId) {
    if (!contaId) return true;
    if (l.conta === contaId || l.destino === contaId) return true;
    return !!l.cartao && Banco.pegar(l.cartao)?.contaPag === contaId;
  },

  resumoMes(mes, contaId) {
    let entra = 0, sai = 0, aReceber = 0, aPagar = 0;
    for (const l of C.lancs()) {
      if (!C.pertence(l, contaId)) continue;
      if (C.mesRef(l) !== mes) continue;
      if (l.natureza === 'receita' && !l.cartao) { entra += l.valor; if (!l.pago) aReceber += l.valor; }
      else if (l.natureza === 'despesa') { sai += l.valor; if (!l.cartao && !l.pago) aPagar += l.valor; }
      else if (l.natureza === 'receita' && l.cartao) sai -= l.valor;   // estorno no cartão diminui o gasto
    }
    return {entra: U.cent(entra), sai: U.cent(sai), sobra: U.cent(entra - sai), aReceber: U.cent(aReceber), aPagar: U.cent(aPagar)};
  },

  // Gasto por categoria no mês (maior primeiro)
  gastosPorCategoria(mes, contaId) {
    const soma = new Map();
    for (const l of C.lancs()) {
      if (!C.pertence(l, contaId)) continue;
      if (C.mesRef(l) !== mes || (l.natureza !== 'despesa' && !(l.natureza === 'receita' && l.cartao))) continue;
      const v = l.natureza === 'despesa' ? l.valor : -l.valor;
      soma.set(l.cat || '', (soma.get(l.cat || '') || 0) + v);
    }
    return [...soma].map(([cat, valor]) => ({cat, valor: U.cent(valor)})).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);
  },

  // ---------- Contas ----------
  // Saldo de uma conta até uma data (sem data = tudo que já foi pago).
  // previsto = true soma também o que ainda vai ser pago ou recebido até essa data.
  // Quanto um lançamento mexe no saldo de uma conta: + entrou, − saiu, 0 não mexe
  efeito(l, contaId, previsto) {
    if ((l.natureza === 'receita' || l.natureza === 'despesa') && l.conta === contaId && !l.cartao && (l.pago || previsto))
      return l.natureza === 'receita' ? l.valor : -l.valor;
    if (l.natureza === 'fatura' && l.conta === contaId) return -l.valor;
    if (l.natureza === 'transf') return (l.destino === contaId ? l.valor : 0) - (l.conta === contaId ? l.valor : 0);
    return 0;
  },
  saldoConta(conta, ate, previsto) {
    let s = +conta.saldoInicial || 0;
    for (const l of C.lancs()) if (!ate || l.data <= ate) s += C.efeito(l, conta.id, previsto);
    return U.cent(s);
  },
  saldoTotal(ate, previsto) { return U.cent(C.contas().reduce((t, c) => t + C.saldoConta(c, ate, previsto), 0)); },

  // Extrato do mês, como no banco: saldo inicial + entrou − saiu = saldo final,
  // contando só o que já foi pago ou recebido. O que ainda falta (de qualquer mês até o fim deste)
  // fica separado em aReceber / aPagar, e "previsto" é o saldo final se tudo acontecer (igual à planilha).
  // antesReceber / antesPagar: a parte do que falta que é de meses anteriores (atrasada).
  // Também devolve o saldo no fim de cada dia (para mostrar na lista).
  extrato(mes, contaId) {
    const contas = contaId ? [Banco.pegar(contaId)].filter(c => c?.tipo === 'conta') : C.contas();
    const ids = [...contas.map(c => c.id)];
    const inicio = `${mes}-01`, fim = U.diaDoMes(mes, 31);
    let inicial = contas.reduce((t, c) => t + (+c.saldoInicial || 0), 0), entrou = 0, saiu = 0, aReceber = 0, aPagar = 0, antesReceber = 0, antesPagar = 0;
    const porDia = new Map();
    for (const l of [...C.lancs()].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0)) {
      if (l.data > fim) break;
      let feito = 0, tudo = 0;
      for (const id of ids) { feito += C.efeito(l, id, false); tudo += C.efeito(l, id, true); }
      const falta = tudo - feito;
      if (falta > 0) aReceber += falta; else aPagar -= falta;
      if (l.data < inicio) { inicial += feito; if (falta > 0) antesReceber += falta; else antesPagar -= falta; continue; }
      if (tudo || feito) porDia.set(l.data, (porDia.get(l.data) || 0) + feito);
      if (feito > 0) entrou += feito; else saiu -= feito;
    }
    const saldoDia = new Map();
    let s = inicial;
    for (const d of [...porDia.keys()].sort()) { s += porDia.get(d); saldoDia.set(d, U.cent(s)); }
    // Faturas dos cartões pagos por estas contas que ainda faltam pagar (vencem até o fim do mês) também são "a pagar"
    for (const f of C.faturasAPagar(fim)) if (ids.includes(f.cartao.contaPag)) { aPagar += f.falta; if (f.vence < inicio) antesPagar += f.falta; }
    const final = U.cent(inicial + entrou - saiu);
    return {inicial: U.cent(inicial), entrou: U.cent(entrou), saiu: U.cent(saiu), final,
      aReceber: U.cent(aReceber), aPagar: U.cent(aPagar), previsto: U.cent(final + aReceber - aPagar),
      antesReceber: U.cent(antesReceber), antesPagar: U.cent(antesPagar), saldoDia, contas};
  },

  // ---------- Cores das contas ----------
  // Cada conta (e cartão) pode ter uma cor. Sem cor escolhida, o nome decide: Inter = laranja, Nubank = roxo.
  // Cartão sem cor usa a cor da conta que paga a fatura.
  CORES: {laranja: '#ff7a00', roxo: '#820ad1', azul: '#1f6fe0', verde: '#0e9f6e', vermelho: '#d63a2f', amarelo: '#e0a800', rosa: '#e04f8a', cinza: '#7a847f'},
  corDe(x) {
    if (!x) return '';
    if (x.cor) return C.CORES[x.cor] || x.cor;
    const n = U.simples(x.nome);
    if (/\binter\b/.test(n)) return C.CORES.laranja;
    if (/\bnu(bank)?\b/.test(n)) return C.CORES.roxo;
    if (x.tipo === 'cartao' && x.contaPag) return C.corDe(Banco.pegar(x.contaPag));
    return '';
  },
  corLanc: l => C.corDe(Banco.pegar(l.cartao || l.conta || l.destino)),

  // ---------- Cartões ----------
  // Crédito que entra em cada fatura: pagou a mais (ou a fatura só teve estorno) → o banco abate na fatura seguinte.
  // Fatura sem compras importadas (sem o PDF) não passa crédito: o pagamento dela era de compras que o app não conhece.
  // Guardado até a lista de dados mudar (o Banco troca a lista inteira a cada gravação).
  creditos(cartao) {
    if (C._cred?.lista !== Banco.lista) C._cred = {lista: Banco.lista, porCartao: new Map()};
    if (C._cred.porCartao.has(cartao.id)) return C._cred.porCartao.get(cartao.id);
    const f = new Map();
    for (const l of C.lancs()) {
      if (l.cartao !== cartao.id || !l.fatura) continue;
      const x = f.get(l.fatura) || {total: 0, pago: 0, itens: 0};
      if (l.natureza === 'despesa') { x.total += l.valor; x.itens++; }
      else if (l.natureza === 'receita') { x.total -= l.valor; x.itens++; }
      else if (l.natureza === 'fatura') x.pago += l.valor;
      f.set(l.fatura, x);
    }
    const entra = new Map();
    let sobra = 0, antes = '';
    for (const fat of [...f.keys()].sort()) {
      const x = f.get(fat);
      if (antes && fat !== U.somarMes(antes, 1)) sobra = 0;   // só passa para o mês seguinte (mês sem nada no meio = não sabemos)
      antes = fat;
      // Fatura com PDF: o crédito é o que o banco escreveu (fatura anterior negativa); o PDF já mostra o que o banco abateu
      const ficha = Banco.pegar(`fi-${cartao.id}-${fat}`);
      if (ficha) sobra = Math.max(0, -(+ficha.anterior || 0));
      entra.set(fat, U.cent(sobra));
      if (!x.itens) { sobra = 0; continue; }
      const s = x.pago + sobra - x.total;
      sobra = s > .005 ? s : 0;
    }
    entra.set('*depois', U.cent(sobra));
    entra.set('*ultima', antes);   // crédito que vai para a próxima fatura que ainda não tem nada
    C._cred.porCartao.set(cartao.id, entra);
    return entra;
  },
  fatura(cartao, fat) {
    const itens = C.lancs().filter(l => l.cartao === cartao.id && l.fatura === fat && (l.natureza === 'despesa' || l.natureza === 'receita'))
      .sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);
    const pagamentos = C.lancs().filter(l => l.natureza === 'fatura' && l.cartao === cartao.id && l.fatura === fat);
    const total = U.cent(itens.reduce((t, l) => t + (l.natureza === 'despesa' ? l.valor : -l.valor), 0));
    const pago = U.cent(pagamentos.reduce((t, l) => t + l.valor, 0));
    const fecha = U.fechamentoFatura(cartao, fat), vence = U.vencimentoFatura(cartao, fat), hoje = U.hoje();
    const cr = C.creditos(cartao);
    const credito = cr.has(fat) ? cr.get(fat) : (fat === U.somarMes(cr.get('*ultima') || '0000-00', 1) ? cr.get('*depois') || 0 : 0);
    let falta = U.cent(Math.max(0, total - pago - credito));
    // Com o PDF: se o que foi pago cobre o total que o banco cobrou, está paga (estorno fora do total, ajustes do banco)
    const ficha = Banco.pegar(`fi-${cartao.id}-${fat}`);
    if (ficha && +ficha.totalBanco > 0) falta = U.cent(Math.max(0, Math.min(falta, ficha.totalBanco - pago)));
    // Estorno que o banco lançou na fatura seguinte mas já abateu desta (Inter): o que falta é igual a esse estorno
    if (falta > 0 && C.lancs().some(l => l.cartao === cartao.id && l.natureza === 'receita' && l.fatura === U.somarMes(fat, 1) && Math.abs(l.valor - falta) < .01)) falta = 0;
    if (falta < .05) falta = 0;   // centavos de arredondamento do banco
    let situacao = 'aberta';
    if (total > 0 && falta <= 0) situacao = 'paga';
    else if (total <= 0 && !itens.length) situacao = 'vazia';
    else if (total <= 0) situacao = 'credito';   // só estornos: o valor passa para a próxima fatura
    else if (hoje > vence && falta > 0) situacao = 'vencida';
    else if (hoje >= fecha) situacao = 'fechada';
    return {fat, itens, pagamentos, total, pago, credito, falta, fecha, vence, situacao};
  },
  // Faturas com valor a pagar que vencem até "ate" (para o pré-cadastro do pagamento e o saldo previsto)
  faturasAPagar(ate) {
    const lista = [];
    for (const k of C.cartoes()) for (const f of C.faturasDoCartao(k)) {
      const fa = C.fatura(k, f);
      if (fa.falta > 0 && fa.vence <= ate) lista.push({cartao: k, fat: f, falta: fa.falta, vence: fa.vence, situacao: fa.situacao});
    }
    return lista;
  },
  // Fatura que está recebendo as compras de hoje
  faturaAtual: cartao => U.faturaDe(U.hoje(), cartao),
  // Todas as faturas que têm alguma coisa (compras ou pagamentos)
  faturasDoCartao(cartao) {
    const s = new Set([C.faturaAtual(cartao)]);
    for (const l of C.lancs()) if (l.cartao === cartao.id && l.fatura) s.add(l.fatura);
    return [...s].sort();
  },
  // Quanto do limite está preso: tudo o que ainda não foi pago, inclusive parcelas futuras
  limiteUsado(cartao) {
    return U.cent(C.faturasDoCartao(cartao).reduce((t, f) => t + C.fatura(cartao, f).falta, 0));
  },

  // ---------- O que vence ----------
  // Contas a pagar/receber até "dias" dias à frente, e as atrasadas. Faturas entram como uma conta só.
  aPagar(dias = 30, contaId) {
    const hoje = U.hoje();
    const ate = new Date(Date.parse(hoje) + dias * 86400000).toISOString().slice(0, 10);
    const lista = [];
    for (const l of C.lancs()) {
      if (!C.pertence(l, contaId)) continue;
      if ((l.natureza === 'despesa' || l.natureza === 'receita') && !l.cartao && !l.pago && l.data <= ate)
        lista.push({tipo: l.natureza, data: l.data, desc: l.nome || l.desc, valor: l.valor, lanc: l, atrasada: l.data < hoje});
    }
    for (const k of C.cartoes()) {
      if (contaId && k.contaPag !== contaId) continue;
      for (const f of C.faturasDoCartao(k)) {
        const fa = C.fatura(k, f);
        if (fa.falta > 0 && fa.vence <= ate)
          lista.push({tipo: 'fatura', data: fa.vence, desc: `Fatura ${k.nome} (${U.nomeMes(f, 'ano')})`, valor: fa.falta, cartao: k, fatura: f, aberta: fa.situacao === 'aberta', atrasada: fa.situacao === 'vencida'});
      }
    }
    return lista.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  },

  // ---------- Orçamento ----------
  // Limite por categoria (igual todo mês) e quanto já foi gasto no mês
  orcamento(mes) {
    const gastos = new Map(C.gastosPorCategoria(mes).map(x => [x.cat, x.valor]));
    return Banco.de('orcamento').filter(o => o.valor > 0 && Banco.pegar(o.cat)).map(o => {
      const gasto = gastos.get(o.cat) || 0;
      return {cat: o.cat, limite: o.valor, gasto, resta: U.cent(o.valor - gasto), pct: gasto / o.valor};
    }).sort((a, b) => b.pct - a.pct);
  },
  // Situação de uma barra de orçamento: ok, perto (80% ou mais) ou passou
  situacaoOrc: pct => pct > 1 ? 'passou' : pct >= .8 ? 'perto' : 'ok',
  // Média gasta por categoria nos 3 meses antes de "mes" (para sugerir o orçamento)
  mediaGastos(mes, meses = 3) {
    const soma = new Map();
    for (let i = 1; i <= meses; i++) for (const x of C.gastosPorCategoria(U.somarMes(mes, -i))) soma.set(x.cat, (soma.get(x.cat) || 0) + x.valor);
    return new Map([...soma].map(([c, v]) => [c, Math.ceil(v / meses / 10) * 10]));
  },

  // ---------- Investimentos e metas ----------
  // Os movimentos em ordem: aplicar soma, resgatar tira, "saldo" é o valor que o banco mostrou naquele dia
  invest(inv) {
    let saldo = 0, aplicado = 0, ultimo = '', ganho = 0;
    // Movimentos anotados à mão + transferências das contas ligadas a este investimento (extrato do banco)
    const doBanco = C.lancs().filter(l => l.invest === inv.id && l.natureza === 'transf')
      .map(l => ({data: l.data, tipo: l.conta ? 'aplicar' : 'resgatar', valor: l.valor}));
    const movs = [...(inv.movs || []).filter(m => !m.lanc), ...doBanco];
    for (const m of movs.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.tipo === 'saldo') - (b.tipo === 'saldo'))) {
      if (m.tipo === 'aplicar') { saldo += m.valor; aplicado += m.valor; }
      else if (m.tipo === 'resgatar') {
        // Resgatou mais do que tinha guardado (o extrato começa depois da 1ª aplicação, ou é o rendimento saindo):
        // o que passa do saldo é ganho, e o saldo para no zero em vez de ficar negativo
        const tira = Math.min(m.valor, Math.max(0, saldo));
        ganho += m.valor - tira; saldo -= tira; aplicado = Math.max(0, aplicado - tira);
      }
      else if (m.tipo === 'saldo') { saldo = m.valor; ultimo = m.data; }
    }
    return {saldo: U.cent(saldo), aplicado: U.cent(aplicado), rendeu: U.cent(saldo - aplicado + ganho), pct: aplicado > 0 ? (saldo - aplicado + ganho) / aplicado : 0, ultimo, ganho: U.cent(ganho)};
  },
  totalInvestido() { return U.cent(Banco.de('invest').reduce((t, i) => t + C.invest(i).saldo, 0)); },
  // Meta: o que foi guardado à mão + o saldo dos investimentos ligados a ela
  meta(m) {
    const amao = (m.movs || []).reduce((t, x) => t + x.valor, 0);
    const invest = Banco.de('invest').filter(i => i.meta === m.id).reduce((t, i) => t + C.invest(i).saldo, 0);
    const tem = U.cent(amao + invest), falta = U.cent(Math.max(0, (+m.alvo || 0) - tem));
    let porMes = 0, meses = 0;
    if (m.prazo && falta > 0) {
      meses = Math.max(1, (+m.prazo.slice(0, 4) - +U.hoje().slice(0, 4)) * 12 + (+m.prazo.slice(5, 7) - +U.hoje().slice(5, 7)));
      porMes = U.cent(falta / meses);
    }
    return {tem, amao: U.cent(amao), invest: U.cent(invest), falta, pct: m.alvo > 0 ? Math.min(1, tem / m.alvo) : 0, porMes, meses};
  },

  // ---------- Contas que se repetem ----------
  // Cria os lançamentos das recorrentes até o mês que vem. Devolve {lancs, recs} para gravar.
  // Cada recorrente lembra o último mês que já criou (ultimo): se você apagar um mês, ele não volta.
  // Até que mês as contas que se repetem ficam criadas: guardado no perfil (Ajustes → Repetem todo mês).
  // Padrão: dezembro do ano que vem. Nunca menos que o mês que vem.
  horizonte() {
    const cfg = Banco.pegar(C.idConfig());
    const minimo = U.somarMes(U.mesDe(U.hoje()), 1);
    const ate = cfg?.recAte || `${+U.hoje().slice(0, 4) + 1}-12`;
    return ate > minimo ? ate : minimo;
  },
  idConfig: () => `cfg-${Banco.perfil || 'p1'}`,
  async mudarHorizonte(ate) {
    const antes = U.copia(Banco.pegar(C.idConfig()));
    await Banco.salvar({...(antes || {}), id: C.idConfig(), tipo: 'config', recAte: ate});
    const {lancs, recs} = C.gerarRecorrentes();
    if (lancs.length) await Banco.salvar([...lancs, ...recs]);
    return {antes, lancs};
  },
  gerarRecorrentes(ateMes = C.horizonte()) {
    const lancs = [], recs = [];
    for (const r of Banco.de('recorrente')) {
      let m = r.ultimo ? U.somarMes(r.ultimo, 1) : r.inicio;
      if (!m) continue;
      let mudou = false;
      for (; m <= ateMes && (!r.fim || m <= r.fim); m = U.somarMes(m, 1)) {
        // Criada a partir de um lançamento antigo: mês que já tem um igual (importado ou lançado à mão) é pulado
        if (!(r.pularIguais && C.temIgual(r, m))) lancs.push(C.lancDaRecorrente(r, m));
        r.ultimo = m; mudou = true;
      }
      if (mudou) recs.push(r);
    }
    return {lancs, recs};
  },
  // Já existe neste mês um lançamento igual ao da conta que se repete? (mesmo tipo, conta/cartão e nome)
  // Igual = mesmo nome e perto do dia (até 7 dias): assim duas cobranças no mês (dia 3 e dia 26) não se confundem
  temIgual(r, mes) {
    const nomes = new Set([r.desc, r.nome].filter(Boolean).map(U.simples));
    const dia = U.diaDoMes(mes, +r.dia || 1);
    return C.lancs().some(l => l.natureza === r.natureza && U.mesDe(l.data) === mes && (r.cartao ? l.cartao === r.cartao : l.conta === r.conta)
      && (l.rec === r.id || (Math.abs(U.diasEntre(l.data, dia)) <= 7
        && (nomes.has(U.simples(l.desc)) || nomes.has(U.simples(l.nome || '')) || nomes.has(U.simples(Regras.titulo(l)))))));
  },
  lancDaRecorrente(r, mes) {
    const data = U.diaDoMes(mes, +r.dia || 1);
    const l = {id: `l-${r.id}-${mes}`, tipo: 'lanc', natureza: r.natureza, data, desc: r.desc, valor: r.valor, cat: r.cat, rec: r.id};
    if (r.nome) l.nome = r.nome;
    if (r.cartao) { l.cartao = r.cartao; const k = Banco.pegar(r.cartao); l.fatura = k ? U.faturaDe(data, k) : U.mesDe(data); }
    else { l.conta = r.conta; l.pago = false; }
    return l;
  },

  // ---------- Parcelas ----------
  // Uma compra parcelada vira um lançamento por parcela, um em cada mês (ou fatura).
  // total é dividido em centavos; o que sobra da divisão vai para a 1ª parcela.
  parcelar(base, total, de, primeira = 1) {
    const grupo = U.novoId('g');
    const cada = Math.floor(total * 100 / de) / 100;
    const resto = U.cent(total - cada * de);
    const k = base.cartao ? Banco.pegar(base.cartao) : null;
    const fat0 = k ? (base.fatura || U.faturaDe(base.data, k)) : null;
    const lista = [];
    for (let n = primeira, i = 0; n <= de; n++, i++) {
      const l = {...base, id: `${grupo}-${n}`, valor: U.cent(n === 1 ? cada + resto : cada), parc: {n, de, grupo}, data: U.somarMesData(base.data, i)};
      if (k) l.fatura = U.somarMes(fat0, i);
      if (!k && i > 0) l.pago = false;
      lista.push(l);
    }
    return lista;
  },

  // Adivinha a categoria pela descrição, olhando os lançamentos antigos com a descrição parecida
  // Tenta primeiro as 2 primeiras palavras ("mercado extra"); se não achar, só a 1ª ("mercado")
  adivinharCategoria(desc, natureza) {
    const limpa = s => U.simples(s).replace(/[\d*#\/.,-]+/g, ' ').split(/\s+/).filter(Boolean);
    const palavras = limpa(desc);
    if (!palavras.length) return '';
    const antigos = C.lancs().filter(l => l.cat && l.natureza === natureza).map(l => ({l, txt: limpa(l.desc).join(' ')}));
    // Regras trazidas de outro perfil (dicionário "descrição → categoria"), valem como lançamentos bem antigos
    const dic = (Banco.pegar('dicionario')?.regras || []).filter(([, cat, nat]) => nat === natureza && Banco.pegar(cat));
    for (const [desc, cat] of dic) antigos.push({l: {cat, data: ''}, txt: limpa(desc).join(' ')});
    for (const n of [2, 1]) {
      if (palavras.length < n || (n === 1 && palavras[0].length < 4)) continue;
      const chave = palavras.slice(0, n).join(' ');
      let melhor = null;
      for (const {l, txt} of antigos) if ((txt === chave || txt.startsWith(chave + ' ')) && (!melhor || l.data > melhor.data)) melhor = l;
      if (melhor) return melhor.cat;
    }
    // Extrato do banco escreve diferente ("Pagamento efetuado - Edp"): procura um nome conhecido
    // (de 3 letras ou mais) como palavra dentro da descrição; o nome mais comprido ganha
    const frase = ' ' + palavras.join(' ') + ' ';
    let achou = null;
    for (const a of antigos) if (a.txt.length >= 3 && frase.includes(' ' + a.txt + ' ') && (!achou || a.txt.length > achou.txt.length || (a.txt.length === achou.txt.length && a.l.data > achou.l.data))) achou = a;
    return achou?.l.cat || '';
  },

  // Dicionário "descrição → categoria" feito com os lançamentos deste perfil (para levar a outro perfil)
  dicionario(lancs = C.lancs()) {
    const m = new Map();
    for (const l of [...lancs].sort((a, b) => a.data < b.data ? -1 : 1)) if (l.cat && l.desc && (l.natureza === 'despesa' || l.natureza === 'receita')) m.set(U.simples(l.desc) + '|' + l.natureza, [l.desc, l.cat, l.natureza]);
    return [...m.values()];
  },

  // Descrições já usadas (para sugerir enquanto digita)
  descricoes() {
    const vistas = new Map();
    for (const l of C.lancs()) if (l.desc && (l.natureza === 'despesa' || l.natureza === 'receita')) vistas.set(l.desc, (vistas.get(l.desc) || 0) + 1);
    return [...vistas].sort((a, b) => b[1] - a[1]).slice(0, 300).map(x => x[0]);
  },

  // Nome curto de onde o dinheiro está: conta ou cartão
  onde(l) {
    if (l.natureza === 'transf') {
      const de = l.conta ? Banco.pegar(l.conta)?.nome : l.invest ? Banco.pegar(l.invest)?.nome : '';
      const para = l.destino ? Banco.pegar(l.destino)?.nome : l.invest ? Banco.pegar(l.invest)?.nome : '';
      return `${de || '—'} → ${para || '—'}`;
    }
    const x = Banco.pegar(l.cartao || l.conta);
    return x ? (l.cartao ? '💳 ' : '') + x.nome : '';
  }
};

// Categorias e conta para quem está começando
C.PADRAO = [
  ['despesa', '🛒', 'Mercado'], ['despesa', '🏠', 'Casa'], ['despesa', '💡', 'Contas da casa'],
  ['despesa', '🚗', 'Transporte'], ['despesa', '💊', 'Saúde'], ['despesa', '🍔', 'Restaurantes'],
  ['despesa', '🎬', 'Lazer'], ['despesa', '🛍️', 'Compras'], ['despesa', '📚', 'Educação'],
  ['despesa', '📺', 'Assinaturas'], ['despesa', '🎁', 'Presentes'], ['despesa', '🐾', 'Pets'],
  ['despesa', '📦', 'Outros gastos'],
  ['receita', '💰', 'Salário'], ['receita', '💵', 'Renda extra'], ['receita', '📈', 'Rendimentos'], ['receita', '💹', 'Proventos'], ['receita', '➕', 'Outras entradas']
];
// Categorias e contas repetidas (mesmo nome), que aparecem quando o app criou as iniciais e depois veio a cópia:
// apaga as cópias que nada usa (nenhum lançamento, conta que se repete, regra, orçamento…). Devolve os ids para apagar.
C.repetidos = function () {
  const grupos = new Map();
  for (const x of Banco.lista) {
    if (x.tipo !== 'categoria' && x.tipo !== 'conta') continue;
    const k = [x.tipo, x.natureza || x.tipoConta || '', U.simples(x.nome)].join('|');
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(x);
  }
  const dup = [...grupos.values()].filter(g => g.length > 1);
  if (!dup.length) return [];
  // Quem é usado: o id aparece dentro de algum outro item
  const usados = new Set(), ids = new Set(dup.flat().map(x => x.id));
  for (const x of Banco.lista) {
    if (ids.has(x.id)) continue;
    for (const v of Object.values(x)) {
      if (typeof v === 'string') { if (ids.has(v)) usados.add(v); }
      else if (v && typeof v === 'object') { const s = JSON.stringify(v); for (const id of ids) if (s.includes(id)) usados.add(id); }
    }
  }
  const apagar = [];
  for (const g of dup) {
    const ordem = [...g].sort((a, b) => (usados.has(b.id) - usados.has(a.id)) || (+b.saldoInicial || 0) - (+a.saldoInicial || 0) || (a.id < b.id ? -1 : 1));
    apagar.push(...ordem.slice(1).filter(x => !usados.has(x.id) && !(+x.saldoInicial)).map(x => x.id));
  }
  return apagar;
};
C.itensIniciais = () => [
  ...C.PADRAO.map(([natureza, icone, nome]) => ({id: U.novoId('k'), tipo: 'categoria', natureza, icone, nome})),
  {id: U.novoId('c'), tipo: 'conta', nome: 'Carteira', tipoConta: 'carteira', saldoInicial: 0}
];
}
