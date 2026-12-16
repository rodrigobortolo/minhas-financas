// Ferramentas pequenas usadas por todos os outros arquivos:
// dinheiro, datas, meses, faturas de cartão, identificadores e o aviso com "Desfazer".
{
const $ = window.$ = id => document.getElementById(id);
// Cada aba (Início, Lançamentos…) se cadastra aqui com uma função desenhar(main)
window.Telas = {};

// Deixa um texto seguro para colocar dentro do HTML (evita que "<" vire uma tag)
const esc = window.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const fmt = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
const U = window.U = {
  // 1234.5 → "R$ 1.234,50"
  dinheiro: v => fmt.format(+v || 0),
  // Sem o "R$", para caber em lugares apertados: 1234.5 → "1.234,50"
  numero: v => (+v || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
  // Arredonda para centavos (0.1 + 0.2 vira 0.3, e não 0.30000000000000004)
  cent: v => Math.round((+v || 0) * 100) / 100,

  // Lê o que a pessoa digitou: "1.234,56", "1234.56", "R$ 50", "-30,5"
  lerValor(txt) {
    if (typeof txt === 'number') return txt;
    let s = String(txt ?? '').replace(/[R$\s]/g, '').trim();
    if (!s) return NaN;
    const neg = /^\(.*\)$/.test(s) || s.startsWith('-');
    s = s.replace(/[()\-+]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');      // formato brasileiro
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, ''); // 1.234.567
    const n = parseFloat(s);
    return isNaN(n) ? NaN : (neg ? -n : n);
  },

  // ---------- Datas (sempre como texto "AAAA-MM-DD", sem fuso horário) ----------
  hoje() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  mesDe: data => String(data).slice(0, 7),                 // "2026-12-15" → "2026-12"
  dia: data => +String(data).slice(8, 10),
  // Soma meses a um mês: ("2026-12", 1) → "2027-01"
  somarMes(mes, n) {
    let [a, m] = mes.split('-').map(Number);
    m += n; a += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return `${a}-${String(m).padStart(2, '0')}`;
  },
  diasNoMes(mes) { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); },
  // Um dia do mês, sem passar do último (dia 31 em fevereiro vira 28 ou 29)
  diaDoMes(mes, dia) { return `${mes}-${String(Math.min(dia, U.diasNoMes(mes))).padStart(2, '0')}`; },
  // Soma meses a uma data, segurando o dia: ("2026-01-31", 1) → "2026-02-28"
  somarMesData(data, n) { return U.diaDoMes(U.somarMes(U.mesDe(data), n), U.dia(data)); },
  diasEntre(de, ate) { return Math.round((Date.parse(ate) - Date.parse(de)) / 86400000); },

  MESES: ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'],
  nomeMes(mes, curto) {
    const [a, m] = mes.split('-').map(Number);
    const n = U.MESES[m - 1];
    return curto ? n.slice(0, 3) + (curto === 'ano' ? '/' + String(a).slice(2) : '') : `${n} de ${a}`;
  },
  maiuscula: s => s.charAt(0).toUpperCase() + s.slice(1),
  dataBR: data => data ? `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}` : '',
  dataCurta: data => data ? `${data.slice(8, 10)}/${data.slice(5, 7)}` : '',

  // ---------- Cartão de crédito ----------
  // Cada fatura tem o nome do mês em que VENCE. Ex.: cartão que fecha dia 28 e vence dia 5:
  // compra em 10/12 → fecha 28/12 → vence 05/01 → fatura "2027-01".
  // Compra feita no dia do fechamento ou depois já vai para a fatura seguinte.
  faturaDe(data, cartao) {
    let fecha = U.mesDe(data);
    if (U.dia(data) >= (+cartao.fechamento || 1)) fecha = U.somarMes(fecha, 1);
    return (+cartao.vencimento || 10) > (+cartao.fechamento || 1) ? fecha : U.somarMes(fecha, 1);
  },
  vencimentoFatura: (cartao, fatura) => U.diaDoMes(fatura, +cartao.vencimento || 10),
  fechamentoFatura(cartao, fatura) {
    const mesFecha = (+cartao.vencimento || 10) > (+cartao.fechamento || 1) ? fatura : U.somarMes(fatura, -1);
    return U.diaDoMes(mesFecha, +cartao.fechamento || 1);
  },

  // Identificador único: prefixo + tempo + sorteio. Ex.: "l-m4k2x9ab-3f9c"
  novoId: prefixo => `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,

  // Texto sem acento e em minúsculas, para buscas e comparações
  simples: s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(),

  // Aviso no rodapé da tela, com botão "Desfazer" opcional
  toast(msg, desfazer) {
    const t = $('toast'), b = $('toast-desfazer');
    $('toast-txt').textContent = msg;
    b.hidden = !desfazer;
    b.onclick = async () => {
      t.hidden = true;
      try { await desfazer(); U.toast('Desfeito'); } catch (e) { U.toast('Não deu para desfazer: ' + e.message); }
      App.desenhar();
    };
    t.hidden = false;
    clearTimeout(U._t);
    U._t = setTimeout(() => t.hidden = true, desfazer ? 7000 : 3500);
  },

  // Baixa um arquivo gerado pelo app (Excel, JSON)
  baixar(nome, conteudo, tipo) {
    const url = URL.createObjectURL(conteudo instanceof Blob ? conteudo : new Blob([conteudo], {type: tipo}));
    const a = Object.assign(document.createElement('a'), {href: url, download: nome});
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  // Preferências de tela guardadas neste navegador (ordem da lista, modo compacto, conta do Início…)
  pref(chave, valor) {
    const k = 'financas-pref-' + chave;
    try { if (valor === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, valor); } catch {}
    return valor;
  },

  // Cópia independente de um objeto (para guardar o "antes" e poder desfazer)
  copia: o => o == null ? o : JSON.parse(JSON.stringify(o))
};
}
