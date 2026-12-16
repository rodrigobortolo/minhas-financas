// Uma janela (dialog) que serve para todos os formulários do app.
// Dlg.abrir({titulo, corpo, salvar, apagar, textoSalvar, aoAbrir})
//   corpo: o HTML dos campos
//   salvar(): grava; se der erro (throw), a mensagem aparece em vermelho e a janela fica aberta
//   apagar(): opcional; mostra o botão 🗑 Apagar
// Não há "Tem certeza?": depois de salvar ou apagar aparece o botão Desfazer.
{
const dlg = $('dlg'), form = $('dlg-form'), erro = $('dlg-erro');
let atual = null;

const Dlg = window.Dlg = {
  abrir(op) {
    atual = op;
    $('dlg-titulo').textContent = op.titulo;
    $('dlg-corpo').innerHTML = op.corpo;
    $('dlg-apagar').hidden = !op.apagar;
    $('dlg-apagar').textContent = op.textoApagar || '🗑 Apagar';
    $('dlg-salvar').hidden = !op.salvar;
    $('dlg-salvar').textContent = op.textoSalvar || 'Salvar';
    $('dlg-cancelar').textContent = op.salvar ? 'Cancelar' : 'Fechar';
    erro.textContent = '';
    dlg.classList.toggle('largo', !!op.largo);
    if (!dlg.open) dlg.showModal();
    op.aoAbrir?.($('dlg-corpo'));
    // No celular o teclado atrapalha: só foca sozinho no computador
    const primeiro = $('dlg-corpo').querySelector('[autofocus]');
    if (primeiro && matchMedia('(pointer:fine)').matches) primeiro.focus();
  },
  fechar() { dlg.close(); atual = null; },
  // Valor de um campo do formulário (pelo id)
  v: id => { const e = $(id); return e ? (e.type === 'checkbox' ? e.checked : e.value.trim()) : ''; },
  // Lê um valor em dinheiro e reclama se estiver errado
  dinheiro(id, nome = 'o valor', podeZero) {
    const n = U.lerValor($(id).value);
    if (isNaN(n) || n < 0 || (!podeZero && n === 0)) { $(id).focus(); throw new Error(`Confira ${nome}`); }
    return U.cent(n);
  }
};

async function rodar(fn, botao) {
  erro.textContent = '';
  botao.disabled = true;
  try { await fn(); Dlg.fechar(); App.desenhar(); }
  catch (e) { erro.textContent = e.message; }
  finally { botao.disabled = false; }
}

form.addEventListener('submit', e => { e.preventDefault(); if (atual?.salvar) rodar(atual.salvar, $('dlg-salvar')); });
$('dlg-apagar').addEventListener('click', () => { if (atual?.apagar) rodar(atual.apagar, $('dlg-apagar')); });
$('dlg-cancelar').addEventListener('click', () => Dlg.fechar());
}
