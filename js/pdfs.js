// PDFs das faturas guardados no computador: botão 📄 Ver PDF na fatura do cartão.
//
// Nada vai para a internet: o app só guarda, neste navegador, a "permissão" para ler uma pasta do computador
// (ex.: minhas-finanças\bkp, com as subpastas Inter e Nubank). Na hora de abrir, lê o arquivo e mostra numa aba nova.
// Funciona no Chrome e no Edge do computador (no celular não existe esse recurso).
//
// Como acha a fatura: pela data do vencimento no nome do arquivo
//   Inter:  Inter_Fatura_2026-12-10.pdf  ou  0000090370_7097_20171210.pdf
//   Nubank: Nubank_2026-12-15.pdf
// (NU_..._01ABR2018_30ABR2018.pdf é extrato da conta, não fatura: fica de fora)
{
const P = window.Pdfs = {};
P.suportado = 'showDirectoryPicker' in window;

// ---------- Guardar a pasta (IndexedDB, só neste navegador) ----------
const BD = 'financas-arquivos';
function bd() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pastas');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
async function lerPasta() {
  try {
    const db = await bd();
    return await new Promise(ok => { const q = db.transaction('pastas').objectStore('pastas').get('faturas'); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); });
  } catch { return null; }
}
async function gravarPasta(h) {
  const db = await bd();
  await new Promise((ok, erro) => { const t = db.transaction('pastas', 'readwrite'); t.objectStore('pastas').put(h, 'faturas'); t.oncomplete = ok; t.onerror = () => erro(t.error); });
}

let pasta = null, indice = null;
P.nomePasta = () => pasta?.name || '';
P.iniciar = async () => { if (P.suportado) pasta = await lerPasta(); };

// ---------- Achar as faturas na pasta ----------
// Devolve Map('inter|2026-12' → [arquivo, ...])
P.banco = caminho => {
  const s = U.simples(caminho);
  if (/nubank|(^|\/)nu_/.test(s)) return 'nubank';
  if (/inter|(^|\/)\d{10}_\d{4}_\d{8}/.test(s)) return 'inter';
  return '';
};
P.mesDoNome = nome => {
  if (/^nu_\d+_\d{2}[a-z]{3}\d{4}_/i.test(nome)) return '';     // extrato da conta do Nubank
  if (/^extrato/i.test(nome)) return '';
  const m = nome.match(/(20\d{2})-?(\d{2})-?(\d{2})/);
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2]}` : '';
};
async function varrer(dir, caminho, mapa, nivel) {
  for await (const [nome, h] of dir.entries()) {
    if (h.kind === 'directory') { if (nivel < 3 && !/^[._]/.test(nome)) await varrer(h, `${caminho}${nome}/`, mapa, nivel + 1); continue; }
    if (!/\.pdf$/i.test(nome)) continue;
    const banco = P.banco(caminho + nome), mes = P.mesDoNome(nome);
    if (!banco || !mes) continue;
    const k = `${banco}|${mes}`;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push({nome, caminho: caminho + nome, h});
  }
}
P._varrer = varrer;
P._usar = (h, mapa) => { pasta = h; indice = mapa || null; };   // para testes

async function permissao(pedir) {
  if (!pasta) return false;
  try {
    if (await pasta.queryPermission({mode: 'read'}) === 'granted') return true;
    return pedir && await pasta.requestPermission({mode: 'read'}) === 'granted';
  } catch { return false; }
}

// Banco do cartão: pelo nome do cartão ou da conta que paga
const bancoDoCartao = k => P.banco(k.nome) || P.banco(Banco.pegar(k.contaPag)?.nome || '');

// ---------- Escolher a pasta ----------
P.escolher = async () => {
  if (!P.suportado) return U.toast('Use o Chrome ou o Edge no computador para abrir os PDFs');
  try {
    const h = await window.showDirectoryPicker({id: 'faturas', mode: 'read'});
    await gravarPasta(h);
    pasta = h; indice = new Map();
    await varrer(h, '', indice, 0);
    const n = [...indice.values()].reduce((t, l) => t + l.length, 0);
    U.toast(n ? `Pasta "${h.name}": ${n} faturas em PDF encontradas` : `Não achei faturas em PDF na pasta "${h.name}" (escolha a pasta bkp, que tem Inter e Nubank)`);
    App.desenhar();
  } catch (e) { if (e.name !== 'AbortError') U.toast('Não consegui usar a pasta: ' + e.message); }
};

// ---------- Abrir o PDF de uma fatura ----------
P.abrir = async (k, fat) => {
  if (!P.suportado) return U.toast('Abrir o PDF só funciona no Chrome ou no Edge do computador');
  if (!pasta) return P.explicar();
  // A aba é aberta já no clique (senão o navegador bloqueia como pop-up) e recebe o PDF depois
  const aba = window.open('', '_blank');
  try {
    if (!await permissao(true)) { aba?.close(); return U.toast('Sem permissão para ler a pasta. Toque de novo e escolha "Permitir"'); }
    if (!indice) { indice = new Map(); await varrer(pasta, '', indice, 0); }
    const banco = bancoDoCartao(k);
    const lista = indice.get(`${banco}|${fat}`) || [];
    if (!lista.length) { aba?.close(); return U.toast(`Não achei o PDF da fatura ${k.nome} de ${U.nomeMes(fat, 'ano')} na pasta "${pasta.name}"`); }
    const arq = lista.sort((a, b) => a.nome.length - b.nome.length)[0];   // "_1" (cópia) fica por último
    const file = await arq.h.getFile();
    const url = URL.createObjectURL(new Blob([await file.arrayBuffer()], {type: 'application/pdf'}));
    if (aba) aba.location.href = url; else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (e) { aba?.close(); U.toast('Não consegui abrir o PDF: ' + e.message); }
};

// Ainda sem pasta: explica e deixa escolher
P.explicar = () => Dlg.abrir({
  titulo: '📄 PDFs das faturas no seu computador',
  textoSalvar: '📁 Escolher a pasta',
  corpo: `<p style="margin:0 0 8px">Escolha a pasta onde estão as faturas em PDF (a sua <b>bkp</b>, com as pastas <b>Inter</b> e <b>Nubank</b>).</p>
    <ul style="margin:0;padding-left:18px;font-size:14px">
      <li><b>Nada vai para a internet</b>: o app só lê o arquivo no seu computador e mostra numa aba nova.</li>
      <li>Fica guardado só <b>neste navegador</b>. No celular e em outros computadores o botão não abre nada.</li>
      <li>O navegador pode pedir para <b>Permitir</b> de novo quando você abrir o app outro dia.</li>
      <li>PDF com senha (Inter): o próprio navegador pede a senha.</li>
    </ul>`,
  salvar: async () => { setTimeout(P.escolher, 50); }
});
}
