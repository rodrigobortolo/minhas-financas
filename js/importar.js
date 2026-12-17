// Entrar e sair dados: extrato do banco (CSV ou OFX), Excel (.xlsx) e cópia de segurança (JSON).
//
// Extrato: o app lê o arquivo, mostra uma prévia (com a categoria adivinhada e os repetidos desmarcados)
// e só grava as linhas marcadas. Funciona com o OFX de qualquer banco e com CSVs que tenham
// colunas de data, descrição e valor (Nubank, Inter, C6, Itaú e outros).
{
const I = window.Importar = {};

// ---------- Ler arquivos ----------
// Muitos bancos ainda salvam em "Windows-1252" (acentos viram �): se acontecer, lê de novo assim
async function lerTexto(arquivo) {
  const buf = await arquivo.arrayBuffer();
  const utf = new TextDecoder('utf-8').decode(buf);
  return utf.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf;
}

// OFX: cada movimento fica entre <STMTTRN> e </STMTTRN>
function lerOFX(txt) {
  const campo = (bloco, nome) => (bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i')) || [])[1]?.trim() || '';
  const linhas = [];
  for (const m of txt.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
    const b = m[1], d = campo(b, 'DTPOSTED');
    const valor = U.lerValor(campo(b, 'TRNAMT').replace(',', '.'));
    if (!/^\d{8}/.test(d) || isNaN(valor)) continue;
    const desc = [campo(b, 'MEMO'), campo(b, 'NAME')].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' - ');
    linhas.push({data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, desc: desc || 'Sem descrição', valor, fitid: campo(b, 'FITID')});
  }
  return linhas;
}

// CSV: descobre o separador e as colunas pelo nome (Data, Descrição/Histórico/Título, Valor)
function lerCSV(txt) {
  const linhasTxt = txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!linhasTxt.length) return [];
  const sep = [';', ',', '\t'].map(s => [s, (linhasTxt[0].match(new RegExp(s === '\t' ? '\t' : '\\' + s, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const quebrar = l => { const r = []; let cur = '', aspas = false;
    for (const ch of l) { if (ch === '"') aspas = !aspas; else if (ch === sep && !aspas) { r.push(cur.trim()); cur = ''; } else cur += ch; }
    r.push(cur.trim()); return r; };
  // A linha de títulos pode não ser a primeira (alguns bancos põem o nome da conta antes)
  let iTit = linhasTxt.findIndex(l => /data|date/i.test(l) && /valor|amount|value|quantia/i.test(l));
  if (iTit < 0) throw new Error('não achei as colunas de data e valor neste CSV');
  const tit = quebrar(linhasTxt[iTit]).map(U.simples);
  const col = (...nomes) => tit.findIndex(t => nomes.some(n => t === n || t.startsWith(n)));
  const cData = col('data', 'date', 'dt');
  const cValor = col('valor', 'amount', 'value', 'quantia');
  const cDesc = col('descricao', 'description', 'title', 'titulo', 'historico', 'lancamento', 'estabelecimento', 'memo');
  const cId = col('identificador', 'id');
  const linhas = [];
  for (const l of linhasTxt.slice(iTit + 1)) {
    const c = quebrar(l);
    const data = lerData(c[cData]), valor = U.lerValor(c[cValor]);
    if (!data || isNaN(valor)) continue;
    linhas.push({data, valor, desc: (cDesc >= 0 ? c[cDesc] : '') || 'Sem descrição', fitid: cId >= 0 ? c[cId] : ''});
  }
  return linhas;
}
// "15/12/2026", "15/12/26", "2026-12-15"
function lerData(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

// Palavras que já dizem a categoria (quando ainda não há lançamentos antigos parecidos)
const PISTAS = [
  [/uber|99 ?(app|pop|taxi)|posto|shell|ipiranga|petrobras|combust|estaciona|sem parar|metro|bilhete|perua/, 'Transporte'],
  [/ifood|rappi|restaur|lanchon|padaria|burger|pizza|\bbar\b|cafe|mc ?donald/, 'Restaurantes'],
  [/\bmercado (?!livre|pago)|mercadinho|supermerc|carrefour|assai|atacad|pao de acucar|hortifruti|sacolao|daki|tres coracoes|extra hiper|hipermerc|\bhiper\b|sonda|dia brasil|oxxo|acougue|padaria/, 'Mercado'],
  [/amazon|mercado livre|intershop|shopee|aliexpress|magalu|gift ?card|material constru/, 'Compras'],
  [/farmac|drogaria|droga|raia|pacheco|hospital|clinica|laborat|unimed|amil/, 'Saúde'],
  [/netflix|spotify|prime video|amazon prime|disney|hbo|max\b|youtube|deezer|globoplay|icloud|google one|\bgpt\b|chatgpt|openai/, 'Assinaturas'],
  [/enel|eletropaulo|light|cemig|copel|\bedp\b|sabesp|agua|energia|internet|vivo|claro|tim\b|oi\b|net\b|gas\b|comgas|intercel|nucel|celular|recarga|inter cel|i-gas/, 'Contas da casa'],
  [/aluguel|condominio|iptu|guarda.noturno/, 'Casa'],
  [/escola|faculdade|curso|udemy|alura|livraria/, 'Educação'],
  [/petz|cobasi|pet/, 'Pets'],
  [/cinema|ingresso|steam|playstation|xbox|nintendo|show/, 'Lazer'],
  [/salario|folha|pagto salario|vencimento|^pgto$|^adto$|^13/, 'Salário'],
  [/cashback|ca\$hback/, 'Outras entradas'],
  [/rendimento|juros|remuneracao/, 'Rendimentos'],
  [/^[a-z]{4}\d{1,2}$|porquinho|credito evento b3|transferencia de saldo nuinvest|\bprov\b|juros s.capital|dividend/, 'Proventos'],
  [/^saque|iof /, 'Outros gastos']
];
const pista = I.pista = function (desc, natureza) {
  const d = U.simples(desc);
  for (const [re, nome] of PISTAS) if (re.test(d)) {
    const c = Calc.categorias(natureza).find(c => U.simples(c.nome) === U.simples(nome));
    if (c) return c.id;
  }
  return '';
};

// ---------- Importar extrato ----------
I.extrato = function (destinoId) {
  const contas = Calc.contas(), cartoes = Calc.cartoes();
  if (!contas.length && !cartoes.length) return U.toast('Cadastre uma conta ou cartão primeiro (em Ajustes)');
  let linhas = [];
  Dlg.abrir({
    titulo: '📥 Importar extrato',
    largo: true,
    corpo: `<div style="display:grid;gap:12px">
      <div class="campos">
        <label>Para onde vão os lançamentos<select id="x-dest">
          <optgroup label="Contas">${contas.map(c => `<option value="${c.id}"${c.id === destinoId ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</optgroup>
          ${cartoes.length ? `<optgroup label="Cartões">${cartoes.map(c => `<option value="${c.id}"${c.id === destinoId ? ' selected' : ''}>💳 ${esc(c.nome)}</option>`).join('')}</optgroup>` : ''}
        </select></label>
        <label>Arquivo do banco (.ofx ou .csv)<input id="x-arq" type="file" accept=".ofx,.csv,.txt,.qfx,.pdf"></label>
        <label class="so-xcartao">Fatura<select id="x-fatura"></select></label>
        <label class="check so-xcartao" style="align-self:end"><input type="checkbox" id="x-positivo" checked> Valores positivos são gastos</label>
      </div>
      <p class="mut" style="margin:0;font-size:13px">No app do banco, procure “Exportar extrato” ou “Baixar fatura” e escolha OFX (melhor) ou CSV. Nada é gravado antes de você conferir.</p>
      <div id="x-previa"></div></div>`,
    textoSalvar: 'Importar',
    aoAbrir() {
      const dest = () => Banco.pegar($('x-dest').value);
      const mostrar = () => {
        const k = dest(), cartao = k?.tipo === 'cartao';
        document.querySelectorAll('.so-xcartao').forEach(e => e.hidden = !cartao);
        if (cartao) {
          const atual = Calc.faturaAtual(k);
          $('x-fatura').innerHTML = `<option value="">Pela data de cada compra</option>` +
            [-2, -1, 0, 1].map(i => U.somarMes(atual, i)).map(m => `<option value="${m}">Todas na fatura de ${U.nomeMes(m)}</option>`).join('');
        }
        desenharPrevia();
      };
      $('x-dest').onchange = mostrar;
      $('x-positivo').onchange = desenharPrevia;
      $('x-fatura').onchange = desenharPrevia;
      $('x-arq').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        $('dlg-erro').textContent = '';
        // PDF de fatura: quem lê é a outra janela (Inter e Nubank, com conferência do total)
        if (/\.pdf$/i.test(f.name)) { Dlg.fechar(); return Bancos.abrir(); }
        try {
          const txt = await lerTexto(f);
          linhas = /<OFX>|<STMTTRN>/i.test(txt) ? lerOFX(txt) : lerCSV(txt);
          if (!linhas.length) throw new Error('não achei nenhum lançamento no arquivo');
          // Fatura de cartão do Nubank e outros: gastos vêm positivos. Extrato de conta: gastos vêm negativos.
          if (dest()?.tipo === 'cartao') $('x-positivo').checked = linhas.filter(l => l.valor > 0).length >= linhas.length / 2;
          desenharPrevia();
        } catch (er) { linhas = []; $('x-previa').innerHTML = ''; $('dlg-erro').textContent = 'Não consegui ler: ' + er.message; }
      };
      mostrar();
    },
    salvar: async () => {
      const marcadas = [...document.querySelectorAll('#x-previa tbody tr')].filter(tr => tr.querySelector('.x-ok').checked);
      if (!marcadas.length) throw new Error(linhas.length ? 'Nenhuma linha marcada' : 'Escolha o arquivo do banco');
      const k = Banco.pegar($('x-dest').value), cartao = k.tipo === 'cartao';
      const novos = marcadas.map(tr => {
        const x = linhas[+tr.dataset.i];
        const l = {id: U.novoId('l'), tipo: 'lanc', natureza: x.natureza, data: x.data, desc: x.desc, valor: Math.abs(x.valor), cat: tr.querySelector('.x-cat').value};
        if (x.fitid) l.fitid = x.fitid;
        if (cartao) { l.cartao = k.id; l.fatura = $('x-fatura').value || U.faturaDe(x.data, k); }
        else { l.conta = k.id; l.pago = true; }
        return l;
      });
      await Banco.salvar(novos);
      U.toast(`${novos.length} lançamentos importados`, () => Banco.apagar(novos.map(n => n.id)));
    }
  });

  function desenharPrevia() {
    const box = $('x-previa');
    if (!linhas.length) { box.innerHTML = ''; return; }
    const k = Banco.pegar($('x-dest').value), cartao = k?.tipo === 'cartao';
    const positivoGasto = cartao && $('x-positivo').checked;
    const existentes = Calc.lancs().filter(l => l.conta === k.id || l.cartao === k.id);
    let marcadas = 0;
    const tr = linhas.map((x, i) => {
      x.natureza = (positivoGasto ? x.valor > 0 : x.valor < 0) ? 'despesa' : 'receita';
      const nat = x.natureza;
      // Repetido: mesmo FITID, ou mesma data e mesmo valor
      const rep = existentes.find(l => (x.fitid && l.fitid === x.fitid) || (l.data === x.data && Math.abs(l.valor - Math.abs(x.valor)) < .005 && (l.natureza === nat || l.natureza === 'fatura')));
      const pagFatura = cartao ? (nat === 'receita' && /pagamento|pgto/i.test(x.desc)) : /fatura|cartao de credito|cartão de crédito/i.test(x.desc);
      const ok = !rep && !pagFatura && Math.abs(x.valor) > 0;
      if (ok) marcadas++;
      const cat = Calc.adivinharCategoria(x.desc, nat) || pista(x.desc, nat);
      const aviso = rep ? 'já existe' : pagFatura ? (cartao ? 'pagamento da fatura' : 'parece pagamento de fatura: use “Pagar fatura” em Cartões') : '';
      return `<tr data-i="${i}"${ok ? '' : ' class="rep"'}>
        <td><input type="checkbox" class="x-ok"${ok ? ' checked' : ''} aria-label="Importar esta linha"></td>
        <td>${U.dataCurta(x.data)}</td>
        <td style="min-width:160px">${esc(x.desc)}${aviso ? `<br><span class="pill${rep ? '' : ' perto'}">${aviso}</span>` : ''}</td>
        <td class="n ${nat === 'receita' ? 'entra' : ''}">${nat === 'receita' ? '+' : '−'}${U.dinheiro(Math.abs(x.valor))}</td>
        <td><select class="x-cat" aria-label="Categoria"><option value="">—</option>${Calc.categorias(nat).map(c => `<option value="${c.id}"${c.id === cat ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('')}</select></td></tr>`;
    }).join('');
    box.innerHTML = `<p style="margin:0 0 6px"><b>${linhas.length}</b> linhas no arquivo, <b id="x-n">${marcadas}</b> marcadas. Confira as categorias.</p>
      <div class="previa"><table class="tabela"><thead><tr><th><input type="checkbox" id="x-todas" aria-label="Marcar todas"></th><th>Data</th><th>Descrição</th><th>Valor</th><th>Categoria</th></tr></thead><tbody>${tr}</tbody></table></div>`;
    const contar = () => $('x-n').textContent = box.querySelectorAll('.x-ok:checked').length;
    box.querySelectorAll('.x-ok').forEach(c => c.onchange = () => { c.closest('tr').classList.toggle('rep', !c.checked); contar(); });
    $('x-todas').onchange = e => { box.querySelectorAll('.x-ok').forEach(c => { c.checked = e.target.checked; c.closest('tr').classList.toggle('rep', !c.checked); }); contar(); };
    $('dlg-salvar').textContent = 'Importar marcadas';
  }
};

// ---------- Excel ----------
function carregarXLSX() {
  return window.XLSX ? Promise.resolve() : new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => erro(new Error('não consegui carregar a biblioteca do Excel'));
    document.head.appendChild(s);
  });
}
I.carregarXLSX = carregarXLSX;
const TIPO_NOME = {despesa: 'Despesa', receita: 'Receita', transf: 'Transferência', fatura: 'Pagamento de fatura'};

I.exportarExcel = async function () {
  await carregarXLSX();
  const lancs = [...Calc.lancs()].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  const linhas = lancs.map(l => ({
    'ID (não altere)': l.id,
    'Data': U.dataBR(l.data),
    'Tipo': TIPO_NOME[l.natureza] || l.natureza,
    'Descrição': l.desc || '',
    'Nome (legível)': l.nome || '',
    'Categoria': l.cat ? Calc.cat(l.cat).nome : '',
    'Conta ou cartão': Calc.onde(l).replace(/^💳 /, ''),
    'Fatura': l.fatura ? `${l.fatura.slice(5, 7)}/${l.fatura.slice(0, 4)}` : '',
    'Valor': l.natureza === 'despesa' ? -l.valor : l.valor,
    'Pago': l.cartao || l.natureza === 'transf' || l.natureza === 'fatura' ? '' : (l.pago ? 'sim' : 'não'),
    'Parcela': l.parc ? `${l.parc.n}/${l.parc.de}` : '',
    'Observação': l.obs || ''
  }));
  // Resumo por mês
  const meses = [...new Set(lancs.map(Calc.mesRef))].sort();
  const resumo = meses.map(m => { const r = Calc.resumoMes(m); return {'Mês': `${m.slice(5, 7)}/${m.slice(0, 4)}`, 'Entradas': r.entra, 'Saídas': r.sai, 'Sobra': r.sobra}; });
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{'ID (não altere)': '', 'Data': '', 'Tipo': '', 'Descrição': '', 'Nome (legível)': '', 'Categoria': '', 'Conta ou cartão': '', 'Fatura': '', 'Valor': '', 'Pago': '', 'Parcela': '', 'Observação': ''}]);
  ws['!cols'] = [{wch: 26}, {wch: 11}, {wch: 12}, {wch: 34}, {wch: 24}, {wch: 18}, {wch: 18}, {wch: 9}, {wch: 12}, {wch: 6}, {wch: 8}, {wch: 30}];
  linhas.forEach((_, i) => { const c = ws[XLSX.utils.encode_cell({r: i + 1, c: 8})]; if (c) c.z = '#,##0.00'; });
  XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo.length ? resumo : [{'Mês': '', 'Entradas': '', 'Saídas': '', 'Sobra': ''}]), 'Resumo por mês');
  XLSX.writeFile(wb, `financas-${U.hoje()}.xlsx`);
  U.toast(`Excel com ${linhas.length} lançamentos baixado`);
};

async function importarExcel(arquivo) {
  await carregarXLSX();
  const wb = XLSX.read(await arquivo.arrayBuffer(), {cellDates: false, cellStyles: true});
  // Planilha da B3 (Movimentação ou Posição): vai para a Carteira
  if (!wb.Sheets['Lançamentos'] && window.Carteira?.reconhece(wb)) return Carteira.importar([arquivo]);
  // Não é o Excel exportado pelo app (sem a coluna ID)? Tenta como a planilha antiga de meses lado a lado
  if (!wb.Sheets['Lançamentos'] && Planilha.reconhece(wb)) return Planilha.abrir(wb);
  const ws = wb.Sheets['Lançamentos'] || wb.Sheets[wb.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(ws, {defval: '', raw: true});
  const porNome = (lista, nome) => lista.find(x => U.simples(x.nome) === U.simples(nome));
  const gravar = [], novasCats = [];
  let novos = 0, atualizados = 0, pulados = 0;
  for (const r of linhas) {
    const pega = (...n) => { for (const k of Object.keys(r)) if (n.some(x => U.simples(k).startsWith(x))) return r[k]; return ''; };
    const id = String(pega('id') || '').trim();
    const dataBruta = pega('data');
    const data = typeof dataBruta === 'number' ? XLSX.SSF.format('yyyy-mm-dd', dataBruta) : lerData(dataBruta);
    const valorBruto = U.lerValor(pega('valor'));
    if (!data || isNaN(valorBruto)) { pulados++; continue; }
    const tipoTxt = U.simples(pega('tipo'));
    const existente = id ? Banco.pegar(id) : null;
    let natureza = tipoTxt.startsWith('rec') ? 'receita' : tipoTxt.startsWith('transf') ? 'transf' : tipoTxt.startsWith('pag') ? 'fatura' : tipoTxt.startsWith('desp') ? 'despesa' : (valorBruto < 0 ? 'despesa' : 'receita');
    const desc = String(pega('descri') || '').trim();
    if (existente && existente.tipo === 'lanc') {
      // Transferência e pagamento de fatura: só data, valor e descrição
      const n = {...existente, data, valor: Math.abs(valorBruto), desc: desc || existente.desc, obs: String(pega('observ') || '')};
      const nome = String(pega('nome') || '').trim();
      if (nome && nome !== n.desc) n.nome = nome; else delete n.nome;
      if (existente.natureza === 'despesa' || existente.natureza === 'receita') {
        const cat = catPorNome(pega('categ'), existente.natureza);
        if (cat) n.cat = cat;
        if (!n.cartao) n.pago = !/^n/i.test(String(pega('pago')));
        else { const k = Banco.pegar(n.cartao), f = String(pega('fatura')); const m = f.match(/(\d{1,2})\/(\d{4})/); n.fatura = m ? `${m[2]}-${m[1].padStart(2, '0')}` : (k ? U.faturaDe(data, k) : n.fatura); }
      }
      gravar.push(n); atualizados++;
      continue;
    }
    if (natureza !== 'despesa' && natureza !== 'receita') { pulados++; continue; }
    const ondeNome = String(pega('conta') || '').trim();
    const onde = porNome(Calc.contas(true), ondeNome) || porNome(Calc.cartoes(true), ondeNome) || Calc.contas()[0];
    if (!onde) { pulados++; continue; }
    const l = {id: U.novoId('l'), tipo: 'lanc', natureza, data, valor: Math.abs(valorBruto), desc: desc || 'Sem descrição', cat: catPorNome(pega('categ'), natureza), obs: String(pega('observ') || '')};
    if (onde.tipo === 'cartao') { l.cartao = onde.id; l.fatura = U.faturaDe(data, onde); }
    else { l.conta = onde.id; l.pago = !/^n/i.test(String(pega('pago'))); }
    gravar.push(l); novos++;
  }
  function catPorNome(nome, natureza) {
    nome = String(nome || '').trim();
    if (!nome) return '';
    const c = porNome(Calc.categorias(natureza), nome) || porNome(novasCats.filter(c => c.natureza === natureza), nome);
    if (c) return c.id;
    const nova = {id: U.novoId('k'), tipo: 'categoria', natureza, nome, icone: '🏷️'};
    novasCats.push(nova);
    return nova.id;
  }
  if (!gravar.length) throw new Error('nenhuma linha com data e valor');
  const antes = gravar.map(g => Banco.pegar(g.id)).filter(Boolean).map(U.copia);
  await Banco.salvar([...novasCats, ...gravar]);
  const novosIds = [...novasCats, ...gravar].filter(g => !antes.some(a => a.id === g.id)).map(g => g.id);
  U.toast(`Excel: ${novos} novos, ${atualizados} atualizados${pulados ? `, ${pulados} linhas puladas` : ''}${novasCats.length ? `, ${novasCats.length} categorias novas` : ''}`,
    async () => { await Banco.apagar(novosIds); await Banco.salvar(antes); });
}

// ---------- JSON ----------
I.exportarJSON = function () {
  const dados = {app: 'minhas-financas', versao: VERSAO.numero, exportado: new Date().toISOString(), itens: Banco.lista};
  U.baixar(`financas-${U.hoje()}.json`, JSON.stringify(dados, null, 1), 'application/json');
  U.toast(`Cópia de segurança com ${Banco.lista.length} itens baixada`);
};

async function importarJSON(arquivo) {
  let dados;
  try { dados = JSON.parse(await lerTexto(arquivo)); } catch { throw new Error('o arquivo não é um JSON válido'); }
  const itens = limparTexto(Array.isArray(dados) ? dados : dados.itens);
  if (!Array.isArray(itens) || !itens.every(x => x && x.id && x.tipo)) throw new Error('este JSON não é uma cópia do Minhas Finanças');
  // Perfil ainda sem lançamentos (só as categorias e a conta Carteira que o app cria no começo):
  // a cópia substitui esses itens iniciais, para não ficar tudo duplicado
  const ids = new Set(itens.map(x => x.id));
  const iniciais = !Banco.de('lanc').length && itens.some(x => x.tipo === 'categoria')
    ? Banco.lista.filter(x => (x.tipo === 'categoria' || x.tipo === 'conta') && !ids.has(x.id)).map(U.copia) : [];
  const antes = itens.map(x => Banco.pegar(x.id)).filter(Boolean).map(U.copia);
  const novosIds = itens.filter(x => !Banco.pegar(x.id)).map(x => x.id);
  if (iniciais.length) await Banco.apagar(iniciais.map(x => x.id));
  await Banco.salvar(itens);
  U.toast(`JSON: ${novosIds.length} itens novos, ${antes.length} atualizados${iniciais.length ? ` (trocou ${iniciais.length} categorias e contas iniciais)` : ''}`,
    async () => { await Banco.apagar(novosIds); await Banco.salvar([...antes, ...iniciais]); });
}

I.arquivo = async function (arquivo) {
  try {
    if (/\.json$/i.test(arquivo.name)) await importarJSON(arquivo);
    else await importarExcel(arquivo);
  } catch (e) { U.toast('Não consegui importar: ' + e.message); }
  if (!$('dlg').open) App.desenhar();
};
}
