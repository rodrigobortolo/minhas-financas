// Ler faturas de cartão em PDF (Nubank e Inter).
//
// O PDF é lido aqui mesmo no aparelho (pdf.js), nada vai para a internet.
// Fatura com senha (o Inter tranca com os 6 primeiros números do CPF): o app pergunta a senha e não guarda.
//
// Cada PDF vira {nome, banco, formato:'PDF da fatura', tipo:'cartao', fatura:'AAAA-MM', linhas:[{data, desc, valor, fitid}], conf}
//   valor negativo = compra (gasto), positivo = crédito (estorno, desconto)
//   pagamentos da fatura ficam de fora: eles já vêm do extrato da conta.
//   conf = {anterior, pagamentos, compras, total, bate} para conferir com o total da fatura.
{
const F = window.Faturas = {};
const MES = {jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12};
const simples = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cent = v => Math.round(v * 100) / 100;
const dois = n => String(n).padStart(2, '0');

// "R$ 1.234,56" "−R$ 2,24" "134,80-" "+ R$ 10,00" "1.234,56" → {v, sinal:'-'|'+'|''} ou null
function dinheiro(cel) {
  const s = String(cel).replace(/\s+/g, ' ').trim();
  const m = s.match(/^([−–+-])?\s*(?:R\$|US\$)?\s*([−–+-])?\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*([−–+-])?$/);
  if (!m) return null;
  const sinal = [m[1], m[2], m[4]].find(Boolean) || '';
  return {v: parseFloat(m[3].replace(/\./g, '').replace(',', '.')), sinal: /[−–-]/.test(sinal) ? '-' : sinal};
}
F._dinheiro = dinheiro;

// Data no começo da linha. Devolve {dia, mes, ano|null}
function dataCel(cel) {
  const s = simples(cel).trim();
  let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return {dia: +m[1], mes: +m[2], ano: +m[3]};
  m = s.match(/^(\d{2})\/(\d{2})$/);
  if (m) return {dia: +m[1], mes: +m[2], ano: null};
  m = s.match(/^(\d{1,2})(?: de)? ([a-z]{3})\.?(?:(?: de)? (\d{4}))?$/);
  if (m && MES[m[2]]) return {dia: +m[1], mes: MES[m[2]], ano: m[3] ? +m[3] : null};
  return null;
}

const PAGAMENTO = /^pagamento (em|recebido|online|on line|efetuado|de fatura|da fatura)|^pagto|^pagamento$|pagamento online de fatura|debito automatico|^pag fatura/;
const CREDITO = /^desconto|estorno|^credito|^cr[eé]dito|reembolso|cashback|^ajuste a credito|^devolucao/;
const IGNORAR = /^(saldo|total|subtotal|limite|fatura anterior|pagamento minimo)/;

// Procura um valor pelo rótulo: na mesma linha, depois do rótulo, ou na linha de baixo na mesma coluna
function valorDo(linhas, rotulo) {
  for (let i = 0; i < linhas.length; i++) {
    const cs = linhas[i];
    const k = cs.findIndex(c => rotulo.test(simples(c)));
    if (k < 0) continue;
    // mesma célula: "no valor de R$ 820,62"
    const m = cs[k].match(/R\$\s*([\d.]+,\d{2})/);
    if (m) return dinheiro(m[1]).v;
    for (let j = k + 1; j < cs.length; j++) { const d = dinheiro(cs[j]); if (d) return d.sinal === '-' ? -d.v : d.v; if (!/^\(?[-+=]\)?$/.test(cs[j].trim())) break; }
    // tabela: rótulos numa linha, valores numa das 3 de baixo, logo abaixo do rótulo (pela posição na página)
    if (cs.xs) for (let j = i + 1; j <= i + 4 && j < linhas.length; j++) {
      const l2 = linhas[j];
      if (!l2.xs) break;
      let melhor = null;
      l2.forEach((c, n) => { const d = dinheiro(c); const dist = Math.abs(l2.xs[n] - cs.xs[k]); if (d && dist < 80 && (!melhor || dist < melhor.dist)) melhor = {v: d.sinal === '-' ? -d.v : d.v, dist}; });
      if (melhor) return melhor.v;
    }
    for (let j = i + 1; j <= i + 3 && j < linhas.length; j++) {
      const vals = linhas[j].map(dinheiro);
      if (vals[k] && (vals.filter(Boolean).length >= cs.length || k === 0)) return vals[k].v;
      const so = vals.filter(Boolean);
      if (so.length === 1 && linhas[j].length === 1) return so[0].v;
    }
  }
  return null;
}

// Todos os valores perto de um rótulo (mesma linha ou até 4 linhas abaixo, perto na página).
// Usado para conferir o total: a fatura do Inter tem "Total da sua fatura", "Limite" e uma simulação de "Total a pagar" juntos.
function valoresDo(linhas, rotulo, ignorar) {
  const out = [];
  for (let i = 0; i < linhas.length; i++) {
    const cs = linhas[i];
    const k = cs.findIndex(c => rotulo.test(simples(c)));
    if (k < 0 || (ignorar && cs.some(c => ignorar.test(simples(c))))) continue;
    const m = cs[k].match(/R\$\s*([\d.]+,\d{2})/);
    if (m) out.push(dinheiro(m[1]).v);
    for (let j = k + 1; j < cs.length; j++) { const d = dinheiro(cs[j]); if (d) { out.push(d.v); break; } }
    for (let j = i + 1; j <= i + 4 && j < linhas.length; j++) {
      const l2 = linhas[j];
      l2.forEach((c, n) => { const d = dinheiro(c); if (d && (!l2.xs || !cs.xs || Math.abs(l2.xs[n] - cs.xs[k]) < 160)) out.push(d.v); });
    }
  }
  return [...new Set(out)];
}

// Linhas → fatura. `linhas` = [[célula, célula…], …] na ordem da página; `nome` = nome do arquivo
function ler(linhas, nome) {
  const texto = linhas.map(l => l.join(' ')).join('\n');
  const t = simples(texto);
  const nm = simples(nome);
  let banco = /nu pagamentos|nubank/.test(t) ? 'nubank' : /banco inter|intermedium|bancointer|inter\.co|inter&co/.test(t) ? 'inter' : '';
  if (!banco) banco = /nubank|\bnu\b/.test(nm) ? 'nubank' : /inter/.test(nm) ? 'inter' : '';

  // Vencimento: pelo nome do arquivo (Nubank_2026-12-15.pdf, Inter_Fatura_2026-12-10.pdf, …_20171210.pdf) ou pelo texto
  let venc = null;
  const n = String(nome).match(/(20\d{2})-?(\d{2})-?(\d{2})(?!\d)/);
  if (n) venc = {ano: +n[1], mes: +n[2], dia: +n[3]};
  if (!venc) {
    const m = t.match(/(?:fatura|vencimento)[^\n\d]{0,30}(\d{1,2})(?: de)? ([a-z]{3})\.?(?: de)? (\d{4})/) ;
    if (m && MES[m[2]]) venc = {ano: +m[3], mes: MES[m[2]], dia: +m[1]};
    else { const d = t.match(/vencimento[^\n\d]{0,30}(\d{2})\/(\d{2})\/(\d{4})/); if (d) venc = {ano: +d[3], mes: +d[2], dia: +d[1]}; }
  }
  if (!venc) for (const l of linhas) { const i = l.findIndex(c => /vencimento/.test(simples(c))); if (i >= 0) { const d = l.map(dataCel).find(x => x && x.ano); if (d) { venc = d; break; } } }
  const fatura = venc ? `${venc.ano}-${dois(venc.mes)}` : '';

  // Transações: linha que começa com data e tem um valor depois da descrição
  const out = [], pagamentos = [], vezes = {};
  // O Nubank antigo não põe sinal: a fatura toda é "valores em R$" e crédito se reconhece pela descrição
  // Decide olhando só as linhas de compra (que começam com data): o resumo pode ter "−R$" ou "+ R$ … de juros" mesmo no modelo sem sinal
  const comSinal = c => /^[−–+-]\s*R\$\s*[\d.]+,\d{2}$/.test(c.trim()) || /^[\d.]+,\d{2}\s*[−–-]$/.test(c.trim()) || /^[−–+-]\s*[\d.]+,\d{2}$/.test(c.trim());
  const comecaComData = c => { c = String(c || ''); if (dataCel(c)) return true;
    const m = c.match(/^(\d{1,2}(?: de)? [a-zç]{3}\.?(?:(?: de)? \d{4})?|\d{2}\/\d{2}(?:\/\d{4})?)\s/i); return !!(m && dataCel(m[1])); };
  const semSinal = !linhas.some(l => l.length > 1 && comecaComData(l[0]) && l.slice(1).some(comSinal));
  // Data colada no começo da descrição, ou valor colado no fim: separa em células
  const DATA_INI = /^(\d{2}\/\d{2}(?:\/\d{4})?|\d{1,2}(?: de)? [a-zç]{3}\.?(?:(?: de)? \d{4})?)\s+(.+)$/i;
  const VALOR_FIM = /^(.*\S)\s+([−–+-]?\s*R\$\s*[−–+-]?\s*\d{1,3}(?:\.\d{3})*,\d{2}-?)$/;
  // Quadro "Compras parceladas - próximas faturas" / "Próxima fatura": são parcelas do mês que vem, não desta fatura.
  // Pula até aparecer de novo o título da lista de compras (o Nubank põe "Próximas faturas" antes das transações).
  let pulando = false;
  for (const cru of linhas) {
    const titulo = simples(cru.join(' ')).trim();
    if (/^(compras parceladas.{0,5}proximas faturas|proximas faturas|proxima fatura)\b/.test(titulo)) { pulando = true; continue; }
    if (/^(transacoes|despesas da fatura|demonstrativo)/.test(titulo)) pulando = false;
    if (pulando) continue;
    let cs = cru.slice();
    const m0 = String(cs[0] || '').match(DATA_INI);
    if (m0 && !dataCel(cs[0]) && dataCel(m0[1])) {
      // "11 de nov. 2023 LOJA": o ano faz parte da data
      const m1 = String(cs[0]).match(/^(\d{1,2}(?: de)? [a-zç]{3}\.?(?: de)? \d{4})\s+(.+)$/i);
      if (m1 && dataCel(m1[1])) cs.splice(0, 1, m1[1], m1[2]); else cs.splice(0, 1, m0[1], m0[2]);
    }
    cs = cs.flatMap(c => { if (dinheiro(c) || dataCel(c)) return [c]; const m = String(c).match(VALOR_FIM); return m ? [m[1], m[2]] : [c]; });
    if (cs.length < 2) continue;
    const d = dataCel(cs[0]);
    if (!d) continue;
    let k = 1;
    if (/^[•*x.\s]+\d{4}$/i.test(cs[k] || '')) k++;               // "•••• 3593" (final do cartão)
    const desc = [];
    while (k < cs.length && !dinheiro(cs[k])) { if (!/^-$/.test(cs[k].trim())) desc.push(cs[k]); k++; }
    if (k >= cs.length || !desc.length) continue;
    // Vários valores seguidos (US$ e R$): vale o último
    let val = dinheiro(cs[k]);
    while (k + 1 < cs.length && dinheiro(cs[k + 1])) val = dinheiro(cs[++k]);
    const texto = desc.join(' ').replace(/\s+/g, ' ').trim();
    const ds = simples(texto);
    if (IGNORAR.test(ds)) continue;
    // Linha do boleto ("10/02/2024 | 001 | R$ | 554,83"): a descrição não tem nenhuma palavra
    if (!/[a-z]{2,}/.test(ds.replace(/r\$/g, '')) || /instruc|beneficiario|cedente|documento|autentica/.test(ds)) continue;
    let ano = d.ano;
    if (!ano && venc) ano = d.mes > venc.mes ? venc.ano - 1 : venc.ano;
    if (!ano) continue;
    const data = `${ano}-${dois(d.mes)}-${dois(d.dia)}`;
    // "Estorno de pagamento": o banco devolveu um pagamento (ex.: débito automático cobrado duas vezes). Não é compra.
    if (/^estorno (de|do) pagamento/.test(ds)) { pagamentos.push({data, desc: texto, valor: -val.v}); continue; }
    if (PAGAMENTO.test(ds)) { pagamentos.push({data, desc: texto, valor: val.v}); continue; }
    const credito = semSinal ? CREDITO.test(ds) : (val.sinal === '-' || val.sinal === '+');
    const valor = cent(credito ? val.v : -val.v);
    const chave = `${banco || 'cartao'}pdf-${fatura}-${data}-${Math.round(valor * 100)}-${ds.replace(/[^a-z0-9]+/g, '').slice(0, 24)}`;
    vezes[chave] = (vezes[chave] || 0) + 1;
    out.push({data, desc: texto, valor, fitid: vezes[chave] > 1 ? `${chave}-${vezes[chave]}` : chave, ordem: out.length});
  }

  // Conferência: fatura anterior − pagamentos + compras = total.
  // O Nubank antigo não põe sinal: a "fatura anterior" pode ser um crédito e "outros lançamentos" pode ser desconto.
  const totais = [/no valor de/, /^total a pagar/, /total des[st]a fatura/, /total da (sua )?fatura|valor total da fatura/].map(r => valorDo(linhas, r)).filter(v => v !== null);
  const total = totais[0] ?? null;
  const anterior = valorDo(linhas, /^fatura anterior|^saldo anterior|^valor da fatura anterior/) || 0;
  const pagos = cent(pagamentos.reduce((s, p) => s + p.valor, 0));
  const compras = cent(-out.reduce((s, x) => s + x.valor, 0));
  const perto = (a, b) => Math.abs(cent(a) - cent(b)) < 0.05;
  const doPeriodo = valorDo(linhas, /^total de compras|despesas do mes/);
  const outros = valorDo(linhas, /^outros lancamentos/) || 0;
  // O Inter deixa o estorno ("+ R$") fora do total da fatura: confere também só as compras, sem os créditos
  const brutas = cent(-out.filter(x => x.valor < 0).reduce((s, x) => s + x.valor, 0));
  const contas = [anterior - pagos + compras, -anterior - pagos + compras, compras, brutas];
  let bate = totais.some(t => contas.some(c => perto(Math.abs(c), Math.abs(t))))
    || (doPeriodo !== null && [doPeriodo + outros, doPeriodo - outros].some(c => perto(c, compras)));
  // Rótulos que o Inter usa para o total de verdade (e não a simulação do pagamento mínimo)
  let totalCerto = total;
  if (!bate) {
    const cands = [...valoresDo(linhas, /total da (sua )?fatura|^fatura atual$|despesas do mes|total des[st]a fatura|no valor de/),
                   ...valoresDo(linhas, /^total a pagar/, /encargos|iof|rotativo|financiado/)];
    const ok = cands.find(t => contas.some(c => perto(Math.abs(c), t)));
    if (ok !== undefined) { bate = true; totalCerto = ok; }
  }
  const conf = {total: totalCerto, anterior, pagamentos: pagos, compras, nPag: pagamentos.length, bate};
  conf.listaPag = pagamentos.map(p => ({data: p.data, valor: cent(p.valor)}));
  return {nome, banco, formato: 'PDF da fatura', tipo: 'cartao', fatura, vencimento: venc ? `${venc.ano}-${dois(venc.mes)}-${dois(venc.dia)}` : '', linhas: out, pontos: [], conf};
}
F.ler = ler;

// Parcela escrita na descrição do banco: "Loja - Parcela 2/4", "Loja - 1/8", "Loja Parcela 03 De 10", "Antecipada - Loja - Parcela 3/4"
// Devolve {n, de, base, antecipada} (base = descrição sem a parcela, para achar as outras parcelas da mesma compra) ou null
F.parcela = function (desc) {
  const d = String(desc || '');
  let m = d.match(/^(.*?)\s*-?\s*parcela\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b(.*)$/i);
  if (!m) { const m2 = d.match(/^(.*?)\s+-\s+(\d{1,2})\/(\d{1,2})\s*$/); if (m2) m = [m2[0], m2[1], m2[2], m2[3], '']; }
  if (!m) return null;
  const n = +m[2], de = +m[3];
  if (!(n >= 1 && de >= 2 && n <= de && de <= 99)) return null;
  const antecipada = /^\s*antecipad[ao]\s*-\s*/i.test(m[1]);
  const base = simples(m[1].replace(/^\s*antecipad[ao]\s*-\s*/i, '')).replace(/[^a-z0-9]+/g, ' ').trim();
  return {n, de, base, antecipada};
};

// Junta os pedaços de texto do PDF em linhas (mesma altura na página = mesma linha)
async function linhasDoPdf(dados, senha) {
  const pdfjs = window.pdfjsLib;
  if (!pdfjs) throw new Error('leitor de PDF não carregou');
  const doc = await pdfjs.getDocument({data: dados, password: senha || undefined, isEvalSupported: false}).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const pg = await doc.getPage(p);
    const tc = await pg.getTextContent();
    const its = tc.items.filter(i => i.str && i.str.trim()).map(i => ({s: i.str.replace(/[\u0000-\u001f]/g, ' '), x: i.transform[4], y: Math.round(i.transform[5]),
      w: i.width || 0, fs: Math.abs(i.transform[3]) || Math.abs(i.transform[0]) || 10}));
    its.sort((a, b) => b.y - a.y || a.x - b.x);
    const grupos = [];
    for (const it of its) { let g = grupos.find(g => Math.abs(g.y - it.y) <= 2); if (!g) grupos.push(g = {y: it.y, its: []}); g.its.push(it); }
    grupos.sort((a, b) => b.y - a.y);
    for (const g of grupos) {
      // Pedaços colados (alguns PDFs guardam cada palavra, ou meia palavra, separada) viram uma célula só;
      // espaço grande entre eles = outra coluna
      const cel = [], xs = [];
      let fim = null;
      for (const i of g.its.sort((a, b) => a.x - b.x)) {
        const gap = fim === null ? Infinity : i.x - fim;
        if (fim !== null && i.w > 0 && gap < i.fs * 0.9 && !/\s{2,}$/.test(cel[cel.length - 1])) {
          cel[cel.length - 1] += (gap > i.fs * 0.12 && !/\s$/.test(cel[cel.length - 1]) && !/^\s/.test(i.s) ? ' ' : '') + i.s;
        } else { cel.push(i.s); xs.push(i.x); }
        fim = i.x + (i.w || 0);
      }
      const linha = cel.map(c => c.replace(/\s+/g, ' ').trim()).filter((c, k) => c || (xs.splice(k, 1), false));
      linha.xs = xs;
      out.push(linha);
    }
  }
  await doc.destroy();
  return out;
}
F.linhasDoPdf = linhasDoPdf;

// Lê um arquivo PDF. Se pedir senha, chama pedirSenha(nome, errou) → senha ou null (pular)
// A última senha que deu certo é tentada de novo nos outros PDFs (só enquanto a janela está aberta)
F.lerArquivo = async function (f, pedirSenha, memoria) {
  const buf = new Uint8Array(await f.arrayBuffer());
  let senha = memoria?.senha || '', errou = false;
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    try {
      const linhas = await linhasDoPdf(buf.slice(), senha);
      if (memoria && senha) memoria.senha = senha;
      const r = ler(linhas, f.name);
      r.texto = linhas.map(l => l.join(' | ')).join('\n');
      return r;
    } catch (e) {
      if (e?.name !== 'PasswordException') throw e;
      if (senha) errou = true;
      senha = await pedirSenha(f.name, errou);
      if (!senha) return {nome: f.name, banco: '', linhas: [], pontos: [], pulado: 'sem senha'};
    }
  }
  return {nome: f.name, banco: '', linhas: [], pontos: [], pulado: 'senha errada'};
};

// Carrega o pdf.js só quando precisa (é grande)
let carregando = null;
F.carregar = function () {
  if (window.pdfjsLib) return Promise.resolve();
  return carregando ||= new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/vendor/pdf.worker.min.js'; ok(); };
    s.onerror = () => { carregando = null; erro(new Error('não consegui carregar o leitor de PDF (está sem internet?)')); };
    document.head.appendChild(s);
  });
};

// Janela pequena que pede a senha do PDF. A senha não é guardada em lugar nenhum.
F.pedirSenha = function (nome, errou) {
  return new Promise(ok => {
    let d = document.getElementById('dlg-senha');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'dlg-senha';
      d.innerHTML = `<form method="dialog">
        <h2>🔒 Fatura com senha</h2>
        <p id="ds-txt" style="margin:0"></p>
        <label>Senha do PDF<input id="ds-senha" type="password" autocomplete="off" inputmode="numeric"></label>
        <p class="mut" style="margin:0;font-size:13px">No Inter costuma ser os 6 primeiros números do CPF. A senha só é usada para abrir os PDFs agora; o app não guarda.</p>
        <div class="botoes"><button type="button" class="bt" id="ds-pular">Pular este</button><button class="bt forte" id="ds-ok">Abrir</button></div>
      </form>`;
      document.body.appendChild(d);
    }
    d.querySelector('#ds-txt').innerHTML = `${errou ? '<b style="color:var(--passou)">Senha errada.</b> ' : ''}O arquivo <b>${esc(nome)}</b> está trancado.`;
    const inp = d.querySelector('#ds-senha');
    inp.value = '';
    const fim = v => { d.close(); ok(v); };
    d.querySelector('#ds-pular').onclick = () => fim(null);
    d.querySelector('form').onsubmit = e => { e.preventDefault(); fim(inp.value.trim() || null); };
    d.oncancel = e => { e.preventDefault(); fim(null); };
    d.showModal();
    setTimeout(() => inp.focus(), 50);
  });
};
}
