// A tela: qual aba está aberta, qual mês está escolhido, e o começo de tudo.
// Cada aba é um arquivo que se cadastra em window.Telas com uma função desenhar(main).
{
const App = window.App = {
  mes: U.mesDe(U.hoje()),
  aba: 'inicio',
  filtro: {},     // filtros da aba Lançamentos (categoria, conta, busca…), também usados por atalhos do Início

  desenhar() {
    const main = $('tela');
    const tela = Banco.podeUsar() ? (Telas[App.aba] || Telas.inicio) : Telas.entrar;
    // Cabeçalho: mês e saldo
    $('mes-nome').textContent = U.maiuscula(U.nomeMes(App.mes));
    $('perfil-nome').textContent = Banco.nomePerfil() || '—';
    $('perfil-bt').hidden = !Banco.podeUsar() || !Banco.perfis.length;
    $('mes-hoje').classList.toggle('escondido', App.mes === U.mesDe(U.hoje()));
    $('mesnav').style.visibility = tela.usaMes ? '' : 'hidden';
    $('mes-cal').hidden = !Banco.podeUsar();
    $('mesnav').classList.toggle('sem-mes', !tela.usaMes);   // no celular some de vez (não ocupa espaço)
    $('topo-saldo').textContent = Banco.podeUsar() ? U.dinheiro(Calc.saldoTotal(U.hoje())) : '—';
    $('novo').hidden = !Banco.podeUsar();
    document.querySelectorAll('.abas a').forEach(a => a.setAttribute('aria-current', a.hash === '#' + App.aba ? 'page' : 'false'));
    desenharFaixa();
    // A faixa presa do extrato fica logo abaixo das abas (no celular as abas ficam embaixo)
    const abas = document.querySelector('.abas');
    document.documentElement.style.setProperty('--abas-h', (getComputedStyle(abas).position === 'sticky' ? abas.offsetHeight : 0) + 'px');
    const rolagem = scrollY;
    tela.desenhar(main);
    if (App._mesmaAba) scrollTo(0, rolagem);
    App._mesmaAba = true;
  },

  irPara(aba, filtro) {
    // Guarda de onde veio (Relatórios, Início…) para o botão ← Voltar
    const NOMES = {inicio: 'o Início', relatorios: 'Relatórios', cartoes: 'Cartões', metas: 'Metas', orcamento: 'Orçamento', ajustes: 'Ajustes'};
    App.voltar = App.aba !== aba && NOMES[App.aba] ? {aba: App.aba, nome: NOMES[App.aba], mes: App.mes, filtro: App.filtro, rolagem: scrollY, alvo: aba} : null;
    if (filtro) App.filtro = {onde: U.pref('inicio-conta'), ...filtro};
    if (location.hash !== '#' + aba) location.hash = aba; else { App.aba = aba; App._mesmaAba = false; App.desenhar(); scrollTo(0, 0); }
  },

  // Modo compacto (botão na aba Lançamentos): vale para todas as listas de lançamentos
  // Jeito de mostrar as listas: '0' normal, '1' compacto (uma linha), '2' tabela (data na frente, colunas alinhadas)
  modo() { const m = U.pref('compacto'); return m === '1' || m === '2' ? m : '0'; },
  aplicarCompacto() { document.body.classList.toggle('compacto', App.modo() === '1'); document.body.classList.toggle('tabela', App.modo() === '2'); document.body.classList.toggle('com-obs', U.pref('tab-obs') === '1'); },
  // Os três botões Normal / Compacto / Tabela (Lançamentos e Cartões)
  botoesModo() {
    const m = App.modo(), b = (v, t, tit) => `<button type="button" data-modo="${v}" aria-pressed="${m === v}" title="${tit}">${t}</button>`;
    return `<span class="seg modo-seg" role="group" aria-label="Jeito de mostrar">${b('0', '▤ Normal', 'Com ícone e detalhes')}${b('1', '☰ Compacto', 'Uma linha por lançamento')}${b('2', '▦ Tabela', 'Data na frente e colunas alinhadas')}</span>`;
  },
  ligarModo(onde) { onde.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { U.pref('compacto', b.dataset.modo); App.aplicarCompacto(); App.desenhar(); }); },

  voltarAtras() {
    const v = App.voltar; if (!v) return;
    App.voltar = null; App.filtro = v.filtro; App.mes = v.mes;
    location.hash = v.aba;
    setTimeout(() => scrollTo(0, v.rolagem), 60);
  },
  // Tema de cores (Ajustes): 'oceano' (azul, verde-água e verde) ou 'classico' (verde escuro)
  aplicarTema() {
    const tema = U.pref('tema') || 'oceano';
    document.documentElement.dataset.tema = tema;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', tema === 'classico' ? '#0f2b23' : '#0670b8');
  },

  mudarMes(n) { App.mes = U.somarMes(App.mes, n); App.desenhar(); }
};

// Faixa amarela de avisos: erro da nuvem ou boas-vindas
function desenharFaixa() {
  const f = $('faixa');
  if (Banco.erro) { f.innerHTML = `<span>⚠️ ${esc(Banco.erro)}</span><button class="bt peq" id="fx-tentar">Tentar de novo</button>`; f.hidden = false;
    $('fx-tentar').onclick = () => location.reload();
    return; }
  const novato = Banco.podeUsar() && !Calc.lancs().length && !localStorage.getItem('financas-boas-vindas');
  if (novato) {
    f.innerHTML = `<span>👋 <b>Bem-vindo!</b> Comece cadastrando sua conta do banco e seus cartões em <b>Ajustes</b>. Depois é só tocar em <b>＋</b> a cada gasto.</span>
      <span class="acoes"><a class="bt peq forte" href="#ajustes">Ir para Ajustes</a><button class="bt peq" id="fx-ok">Entendi</button></span>`;
    f.hidden = false;
    $('fx-ok').onclick = () => { try { localStorage.setItem('financas-boas-vindas', '1'); } catch {} App.desenhar(); };
    return;
  }
  f.hidden = true;
}

// Depois de carregar: cria as categorias padrão (só na primeira vez) e as contas que se repetem
let preparando = false;
async function preparar() {
  if (preparando || !Banco.pronto || !Banco.podeUsar()) return;
  preparando = true;
  try {
    if (!Banco.de('categoria').length && !Banco.de('conta').length && !Banco.de('lanc').length) await Banco.salvar(Calc.itensIniciais());
    const repetidos = Calc.repetidos();
    if (repetidos.length) await Banco.apagar(repetidos);
    const {lancs, recs} = Calc.gerarRecorrentes();
    if (lancs.length) await Banco.salvar([...lancs, ...recs]);
  } catch (e) { Banco.erro = 'Não consegui preparar os dados: ' + e.message; }
  preparando = false;
}

// Troca de aba pelo endereço (#inicio, #lancamentos…): o botão Voltar do celular funciona
function lerHash() {
  const aba = location.hash.slice(1);
  App._mesmaAba = App.aba === aba;
  if (App.voltar && App.voltar.alvo !== aba) App.voltar = null;   // foi para outra aba: o Voltar some
  App.aba = Telas[aba] ? aba : 'inicio';
  App.desenhar();
  if (!App._mesmaAba) scrollTo(0, 0);
}
addEventListener('hashchange', lerHash);

$('mes-ant').onclick = () => App.mudarMes(-1);
$('mes-prox').onclick = () => App.mudarMes(1);
$('mes-hoje').onclick = () => { App.mes = U.mesDe(U.hoje()); App.desenhar(); };
// 📅 Calendário: anos e meses (com quantos lançamentos cada um tem) para ir direto a uma data antiga
$('mes-cal').onclick = () => {
  const n = new Map();
  for (const l of Calc.lancs()) { const m = l.natureza === 'transf' || l.natureza === 'fatura' ? U.mesDe(l.data) : Calc.mesRef(l); n.set(m, (n.get(m) || 0) + 1); }
  const meses = [...n.keys(), App.mes, U.mesDe(U.hoje())].sort();
  const anos = [];
  for (let a = +meses[meses.length - 1].slice(0, 4); a >= +meses[0].slice(0, 4); a--) anos.push(a);
  Dlg.abrir({
    titulo: '📅 Ir para o mês',
    largo: true,
    textoSalvar: 'Fechar',
    corpo: `<div class="acoes" style="margin-bottom:8px"><label style="display:flex;gap:6px;align-items:center;color:var(--ink)">Mês e ano<input type="month" id="cal-mes" value="${App.mes}" style="width:180px"></label>
        <button type="button" class="bt peq forte" id="cal-ir">Ir</button></div>
      <div class="cal-meses">${anos.map(a => `<div class="gf-ano">${a}</div>${Array.from({length: 12}, (_, i) => {
        const m = `${a}-${String(i + 1).padStart(2, '0')}`, q = n.get(m) || 0;
        return `<button type="button" data-ir-mes="${m}" class="${q ? '' : 'vazio'}${m === App.mes ? ' atual' : ''}" title="${U.nomeMes(m)}: ${q} lançamentos">${U.MESES[i].slice(0, 3)}<span>${q || '–'}</span></button>`; }).join('')}`).join('')}</div>`,
    aoAbrir() {
      const ir = m => { if (!/^\d{4}-\d{2}$/.test(m)) return; App.mes = m; Dlg.fechar(); App.desenhar(); };
      document.querySelectorAll('[data-ir-mes]').forEach(b => b.onclick = () => ir(b.dataset.irMes));
      $('cal-ir').onclick = () => ir($('cal-mes').value);
      document.querySelector('.cal-meses .atual')?.scrollIntoView({block: 'center'});
    },
    salvar: async () => {}
  });
};
$('novo').onclick = () => Lancamentos.abrir();
$('perfil-bt').onclick = () => Perfis.escolher();

// Atalhos de teclado: N = novo lançamento, ← → = mês anterior/próximo
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('dlg').open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); if (Banco.podeUsar()) Lancamentos.abrir(); }
  if (e.key === 'ArrowLeft' && Telas[App.aba]?.usaMes) App.mudarMes(-1);
  if (e.key === 'ArrowRight' && Telas[App.aba]?.usaMes) App.mudarMes(1);
});

// Virou o dia com o app aberto (ou voltou de outro app): recalcula
document.addEventListener('visibilitychange', () => { if (!document.hidden) Banco.acordar().then(preparar).then(() => App.desenhar()); });

$('versao-topo').textContent = 'v' + VERSAO.numero;
$('sair-topo').hidden = !window.NUVEM?.url;
$('sair-topo').onclick = () => Acesso.menu();
App.aplicarCompacto();
App.aplicarTema();
Pdfs.iniciar().then(() => { if (Pdfs.nomePasta() && App.aba === 'cartoes') App.desenhar(); });
App.aba = Telas[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';
Banco.iniciar(async () => {
  App.desenhar();
  if (!preparando && Banco.pronto && Banco.podeUsar()) { await preparar(); App.desenhar(); }
});
}
