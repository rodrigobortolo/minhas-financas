// Importa a planilha antiga: uma aba por conta, os meses em blocos lado a lado.
//
// Cada bloco tem 4 colunas: Data | Valor | Descrição | Saldo.
//   linha do título: a data do mês (ex.: out/26)
//   linha de baixo:  o saldo inicial, na coluna Saldo
//   depois:          um lançamento por linha (valor negativo = saiu, positivo = entrou)
// A coluna Saldo é fórmula: o app não lê, ele mesmo faz a conta (e confere com a planilha).
// Linha com fundo AMARELO = conta de todo mês: vira "repete todo mês" no app.
// Descrição começando com "Cartão" ou "Fatura" = pagamento da fatura do cartão daquela conta.
{
const P = window.Planilha = {};
const AMARELO = /^(FF)?FFFF00$/i;
const CARTAO = /^\s*(cart[aã]o|fatura)/i;
const PROVENTO = /^[A-Z]{4}\d{1,2}$|porquinho/i;

const ehData = c => c && c.t === 'n' && /[dmy]/i.test(c.z || '') && c.v > 20000 && c.v < 80000;
const dataDe = v => { const d = XLSX.SSF.parse_date_code(v); return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`; };
const amarela = c => !!c?.s?.fgColor?.rgb && AMARELO.test(c.s.fgColor.rgb);

// Tem cara de planilha de meses? (alguma aba com datas de mês numa das primeiras linhas e um saldo embaixo)
P.reconhece = wb => P.ler(wb).contas.length > 0;

// Lê o arquivo e devolve {contas: [{nome, saldoInicial, saldoPlanilha, meses, linhas}]}
P.ler = function (wb) {
  const contas = [];
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome];
    if (!ws || !ws['!ref']) continue;
    const r = XLSX.utils.decode_range(ws['!ref']);
    const cel = (lin, col) => ws[XLSX.utils.encode_cell({r: lin, c: col})];
    // Acha a linha dos títulos: a primeira (até a 6ª) com datas que abrem blocos de 4 colunas
    let tit = -1, blocos = [];
    for (let lin = r.s.r; lin <= Math.min(r.e.r, r.s.r + 5) && tit < 0; lin++) {
      const cols = [];
      for (let col = r.s.c; col <= r.e.c; col++) if (ehData(cel(lin, col))) cols.push(col);
      // Bloco de verdade: tem número (saldo inicial ou valor) na coluna +3 ou +1 logo abaixo
      const bons = cols.filter(col => ['n'].includes(cel(lin + 1, col + 3)?.t) || cel(lin + 2, col + 1)?.t === 'n');
      if (bons.length) { tit = lin; blocos = bons; }
    }
    if (tit < 0) continue;
    const conta = {nome, meses: [], linhas: [], saldoInicial: 0, saldoPlanilha: null};
    blocos.forEach((col, i) => {
      const mes = U.mesDe(dataDe(cel(tit, col).v));
      conta.meses.push(mes);
      if (i === 0) conta.saldoInicial = U.cent(+cel(tit + 1, col + 3)?.v || 0);
      const vistos = {};   // para contar a 1ª, 2ª… vez que a mesma descrição aparece no mês
      for (let lin = tit + 2; lin <= r.e.r; lin++) {
        const cd = cel(lin, col), cv = cel(lin, col + 1), cs = cel(lin, col + 2), cSaldo = cel(lin, col + 3);
        if (i === blocos.length - 1 && cSaldo?.t === 'n') conta.saldoPlanilha = U.cent(cSaldo.v);
        const valor = cv?.t === 'n' ? U.cent(cv.v) : NaN;
        // Linha sem descrição também entra (senão o saldo não bate com a planilha)
        const semDesc = !String(cs?.v ?? '').trim();
        const desc = semDesc ? 'Sem descrição' : String(cs.v).trim();
        if (!ehData(cd) || !valor) continue;
        const chave = U.simples(desc);
        vistos[chave] = (vistos[chave] || 0) + 1;
        const data = dataDe(cd.v);
        conta.linhas.push({data, mes, valor, desc, semDesc, foraDoMes: U.mesDe(data) !== mes, linha: XLSX.utils.encode_cell({r: lin, c: col}),
          fixa: amarela(cd) || amarela(cv) || amarela(cs), vez: vistos[chave], cartao: CARTAO.test(desc)});
      }
    });
    // Saldo final pela conta do app (para conferir com a última célula de saldo da planilha)
    conta.saldoFinal = U.cent(conta.linhas.reduce((t, l) => t + l.valor, conta.saldoInicial));
    if (conta.linhas.length) contas.push(conta);
  }
  return {contas};
};

// Dia mais comum entre as datas (para descobrir o vencimento do cartão pelos pagamentos)
function diaMaisComum(datas) {
  const n = {};
  for (const d of datas) n[U.dia(d)] = (n[U.dia(d)] || 0) + 1;
  return +Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
}

// ---------- A tela de conferência ----------
P.abrir = function (wb) {
  const {contas} = P.ler(wb);
  if (!contas.length) throw new Error('não reconheci os blocos de meses nesta planilha');
  const contasApp = Calc.contas(true), cartoesApp = Calc.cartoes(true);
  const porNome = (lista, nome) => lista.find(x => U.simples(x.nome) === U.simples(nome));
  const temProventos = Calc.categorias('receita').find(c => U.simples(c.nome) === 'proventos');

  // Cartões que vão existir: um por conta que paga fatura
  const cartoes = contas.filter(c => c.linhas.some(l => l.cartao)).map(c => {
    const nome = `Cartão ${c.nome}`, existe = porNome(cartoesApp, nome);
    const vence = existe ? existe.vencimento : diaMaisComum(c.linhas.filter(l => l.cartao).map(l => l.data));
    // Sem saber o fechamento, chuta 7 dias antes do vencimento (dá para mudar aqui e em Ajustes)
    let fecha = vence - 7; if (fecha < 1) fecha += 28;
    return {conta: c.nome, nome, existe, vence, fecha: existe ? existe.fechamento : fecha};
  });

  // Descrições agrupadas: cada grupo recebe uma categoria (o app chuta, você confere)
  const grupos = new Map();
  for (const c of contas) for (const l of c.linhas) {
    if (l.cartao) continue;
    const natureza = l.valor < 0 ? 'despesa' : 'receita';
    const k = U.simples(l.desc) + '|' + natureza;
    if (!grupos.has(k)) grupos.set(k, {k, desc: l.desc, natureza, n: 0, total: 0, fixa: false, contas: new Set()});
    const g = grupos.get(k);
    g.n++; g.total = U.cent(g.total + l.valor); g.fixa ||= l.fixa; g.contas.add(c.nome);
  }
  const lista = [...grupos.values()].sort((a, b) => (b.fixa - a.fixa) || (Math.abs(b.total) - Math.abs(a.total)));
  for (const g of lista) {
    g.cat = Calc.adivinharCategoria(g.desc, g.natureza) || Importar.pista(g.desc, g.natureza);
    if (!g.cat && g.natureza === 'receita' && PROVENTO.test(g.desc)) g.cat = temProventos?.id || '*proventos';
  }

  const opcoes = (natureza, sel) => `<option value="">— escolha —</option>` +
    (natureza === 'receita' && !temProventos ? `<option value="*proventos"${sel === '*proventos' ? ' selected' : ''}>💹 Proventos (nova)</option>` : '') +
    Calc.categorias(natureza).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('');
  // Linhas estranhas: sem descrição ou com data de outro mês (ex.: 01/01/2027 no bloco de dezembro)
  // Data fora do bloco: o app sugere trocar para o mesmo dia no mês do bloco, como a planilha soma (dá para desmarcar)
  const noBloco = l => U.diaDoMes(l.mes, U.dia(l.data));
  const estranhas = contas.flatMap(c => c.linhas.filter(l => l.semDesc || l.foraDoMes).map(l => ({c, l})));
  const avisos = estranhas.map(({c, l}, i) =>
    `${esc(c.nome)}, célula ${l.linha}: ${U.dataBR(l.data)} · ${U.dinheiro(l.valor)} · ${l.semDesc ? '<b>sem descrição</b>' : esc(l.desc)}` +
    (l.foraDoMes ? ` · <b>data fora do bloco de ${U.nomeMes(l.mes, 'ano')}</b>
      <label class="check" style="font-size:14px;margin:2px 0 4px 18px"><input type="checkbox" data-corrige="${i}" checked> Usar ${U.dataBR(noBloco(l))} (mês do bloco, igual à planilha)</label>` : ''));
  const nPag = contas.reduce((t, c) => t + c.linhas.filter(l => l.cartao).length, 0);

  Dlg.abrir({
    titulo: '📒 Importar minha planilha',
    largo: true,
    textoSalvar: 'Importar tudo',
    corpo: `<div style="display:grid;gap:14px">
      <div>
        <b>Contas</b> <span class="mut" style="font-size:13px">(uma por aba)</span>
        ${contas.map(c => {
          const existe = porNome(contasApp, c.nome), confere = c.saldoPlanilha == null || Math.abs(c.saldoPlanilha - c.saldoFinal) < .01;
          return `<div class="item"><div><div class="t">${esc(c.nome)}${existe ? ' <span class="pill">já existe: junta com ela</span>' : ''}</div>
            <div class="s">${U.nomeMes(c.meses[0], 'ano')} a ${U.nomeMes(c.meses[c.meses.length - 1], 'ano')} · ${c.linhas.length} lançamentos · saldo inicial ${U.dinheiro(c.saldoInicial)}</div></div>
            <div class="v n">${U.dinheiro(c.saldoFinal)}<div class="s" style="justify-content:flex-end">${confere ? '<span class="pill ok">✓ igual à planilha</span>' : `<span class="pill atraso">planilha: ${U.dinheiro(c.saldoPlanilha)}</span>`}</div></div></div>`;
        }).join('')}
      </div>
      ${avisos.length ? `<div class="caixa-sub" style="border-color:var(--perto)"><b>⚠️ Confira na planilha (${avisos.length})</b>
        <div style="font-size:14px;display:grid;gap:2px">${avisos.map(a => `<div>${a}</div>`).join('')}</div>
        <span class="dica-c">Elas entram assim mesmo. Data que fica fora do bloco faz a linha cair em outro mês e o saldo daquele mês não bate com a planilha; com a caixinha marcada, o app usa o mês do bloco (e corrige a que já foi importada antes).</span></div>` : ''}
      ${cartoes.length ? `<div><b>Cartões</b> <span class="mut" style="font-size:13px">(${nPag} pagamentos de fatura viram “pagamento de fatura”; as compras vêm depois, pelo extrato do cartão)</span>
        ${cartoes.map((k, i) => `<div class="item"><div class="t">💳 ${esc(k.nome)}${k.existe ? ' <span class="pill">já existe</span>' : ''}</div>
          ${k.existe ? `<div class="s">fecha ${k.fecha} · vence ${k.vence}</div>` : `<div class="acoes" style="gap:6px;flex-wrap:nowrap">
            <label style="display:flex;gap:4px;align-items:center;font-size:13px">fecha dia<input id="pk-f${i}" type="number" min="1" max="31" value="${k.fecha}" style="width:64px;height:36px"></label>
            <label style="display:flex;gap:4px;align-items:center;font-size:13px">vence dia<input id="pk-v${i}" type="number" min="1" max="31" value="${k.vence}" style="width:64px;height:36px"></label></div>`}</div>`).join('')}
      </div>` : ''}
      <div>
        <b>Categorias</b> <span class="mut" style="font-size:13px">(${lista.length} descrições diferentes · 🔁 = amarela, repete todo mês · confira as que estão sem categoria)</span>
        <div class="previa" style="margin-top:6px"><table class="tabela"><thead><tr><th>Descrição</th><th>Vezes</th><th>Total</th><th>Categoria</th></tr></thead><tbody>
          ${lista.map((g, i) => `<tr${g.cat ? '' : ' style="background:light-dark(#fff7e0,#33290c)"'}><td>${g.fixa ? '🔁 ' : ''}${esc(g.desc)}${g.contas.size > 1 || contas.length > 1 ? ` <span class="mut" style="font-size:12px">${esc([...g.contas].join(', '))}</span>` : ''}</td>
            <td>${g.n}</td><td class="n ${g.natureza === 'receita' ? 'entra' : ''}">${U.dinheiro(g.total)}</td>
            <td><select data-g="${i}" aria-label="Categoria de ${esc(g.desc)}">${opcoes(g.natureza, g.cat)}</select></td></tr>`).join('')}
        </tbody></table></div>
      </div>
      <p class="mut" style="margin:0;font-size:13px">As contas amarelas viram “repete todo mês” com o último valor (o mês que vem já aparece em “a pagar”). Linhas iguais às que já estão no app são puladas. Tudo tem Desfazer.</p>
    </div>`,
    salvar: async () => {
      // Lê as escolhas da tela
      lista.forEach((g, i) => g.cat = document.querySelector(`[data-g="${i}"]`).value);
      const novos = [];
      // Categoria Proventos, se escolhida e ainda não existir
      let idProv = temProventos?.id;
      if (lista.some(g => g.cat === '*proventos')) {
        idProv = U.novoId('k');
        novos.push({id: idProv, tipo: 'categoria', natureza: 'receita', icone: '💹', nome: 'Proventos'});
      }
      const catDe = g => g.cat === '*proventos' ? idProv : g.cat;
      // Contas
      const idConta = {};
      for (const c of contas) {
        const existe = porNome(contasApp, c.nome);
        if (existe) idConta[c.nome] = existe.id;
        else { const n = {id: U.novoId('c'), tipo: 'conta', nome: c.nome, tipoConta: 'corrente', saldoInicial: c.saldoInicial}; novos.push(n); idConta[c.nome] = n.id; }
      }
      // Cartões
      const cartaoDe = {};
      cartoes.forEach((k, i) => {
        if (k.existe) { cartaoDe[k.conta] = k.existe; return; }
        const dia = id => { const n = parseInt($(id).value); if (!(n >= 1 && n <= 31)) throw new Error('Os dias do cartão precisam ser de 1 a 31'); return n; };
        const n = {id: U.novoId('k'), tipo: 'cartao', nome: k.nome, fechamento: dia(`pk-f${i}`), vencimento: dia(`pk-v${i}`), limite: 0, contaPag: idConta[k.conta]};
        novos.push(n); cartaoDe[k.conta] = n;
      });
      // Lançamentos (pulando os que já existem iguais)
      const chave = (conta, data, valor, natureza, desc) => [conta, data, U.cent(Math.abs(valor)), natureza, U.simples(desc)].join('|');
      const jaTem = new Map(Calc.lancs().map(l => [chave(l.conta, l.data, l.valor, l.natureza, l.desc), l]));
      estranhas.forEach(({l}, i) => { const cx = document.querySelector(`[data-corrige="${i}"]`); l.dataNova = cx?.checked ? noBloco(l) : ''; });
      const hoje = U.hoje(), recs = [], corrigidos = [], antesCorr = [];
      let pulados = 0;
      for (const c of contas) {
        const conta = idConta[c.nome], ultimoMes = c.meses[c.meses.length - 1];
        const daConta = [];
        for (const l of c.linhas) {
          const natureza = l.cartao ? 'fatura' : l.valor < 0 ? 'despesa' : 'receita';
          const data = l.dataNova || l.data;
          if (jaTem.has(chave(conta, data, l.valor, natureza, l.desc))) { pulados++; continue; }
          // Já importada antes com a data antiga: só corrige a data
          const velha = l.dataNova && jaTem.get(chave(conta, l.data, l.valor, natureza, l.desc));
          if (velha) {
            antesCorr.push(U.copia(velha));
            const n = {...velha, data};
            if (n.cartao) n.fatura = data.slice(0, 7); else n.pago = velha.pago || data <= hoje;
            corrigidos.push(n);
            continue;
          }
          const x = {id: U.novoId('l'), tipo: 'lanc', natureza, data, desc: l.desc, valor: Math.abs(l.valor), conta};
          if (l.cartao) { const k = cartaoDe[c.nome]; x.cartao = k.id; x.fatura = data.slice(0, 7); }
          else { x.cat = catDe(grupos.get(U.simples(l.desc) + '|' + natureza)); x.pago = data <= hoje; }
          novos.push(x);
          if (!l.cartao) daConta.push({l, x});
        }
        // Contas de todo mês. Cada linha amarela entra na recorrente de mesma descrição com o dia mais
        // perto (até 5 dias de diferença); se não tiver, cria uma. Assim o INTERCEL do dia 3 e o do dia 26
        // viram duas contas fixas. Depois, linhas iguais sem cor (esqueceu de pintar) entram se o mês
        // daquela recorrente ainda estiver vazio.
        const daqui = [];
        const achar = (x, mes) => daqui.filter(r => r.natureza === x.natureza && U.simples(r.desc) === U.simples(x.desc) && !r.meses.has(mes))
          .map(r => ({r, dist: Math.abs(r.dia - U.dia(x.data))})).filter(o => o.dist <= 5).sort((a, b) => a.dist - b.dist)[0]?.r;
        const ligar = (r, l, x) => {
          r.meses.add(l.mes); x.rec = r.id;
          if (x.data >= r._data) { r._data = x.data; r.dia = U.dia(x.data); r.valor = x.valor; }   // o último mês vale como padrão
        };
        for (const ordem of [true, false]) {
          for (const {l, x} of [...daConta].sort((a, b) => a.x.data < b.x.data ? -1 : 1)) {
            if (l.fixa !== ordem || x.rec) continue;
            let r = achar(x, l.mes);
            if (!r && ordem) {
              r = {id: U.novoId('r'), tipo: 'recorrente', natureza: x.natureza, desc: x.desc, conta, cat: x.cat, inicio: l.mes, ultimo: ultimoMes, dia: U.dia(x.data), valor: x.valor, _data: '', meses: new Set()};
              daqui.push(r);
            }
            if (r) ligar(r, l, x);
          }
        }
        recs.push(...daqui);
      }
      novos.push(...recs.map(({meses, _data, ...r}) => r));
      await Banco.salvar([...novos, ...corrigidos]);
      const extra = Calc.gerarRecorrentes();
      if (extra.lancs.length) await Banco.salvar([...extra.lancs, ...extra.recs]);
      const ids = [...novos, ...extra.lancs].map(x => x.id);
      const nl = novos.filter(x => x.tipo === 'lanc').length;
      const semCat = novos.filter(x => x.tipo === 'lanc' && x.natureza !== 'fatura' && !x.cat).length;
      U.toast(`Importados ${nl} lançamentos, ${recs.length} contas fixas${corrigidos.length ? `, ${corrigidos.length} datas corrigidas` : ''}${pulados ? `, ${pulados} repetidos pulados` : ''}${semCat ? ` · ${semCat} sem categoria` : ''}`,
        async () => { await Banco.apagar(ids); await Banco.salvar(antesCorr); });
    }
  });
};
}
