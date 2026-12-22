// Aba Ajustes, em três grupos: Meu dinheiro (contas, cartões, categorias, o que se repete, nomes e regras),
// Importar e guardar (extratos, planilha, Excel, cópia JSON, PDFs, nuvem) e Aplicativo (perfis, PIN, tema, versão).
{
const TIPOS_CONTA = {corrente: '🏛️ Conta corrente', poupanca: '🏦 Poupança', carteira: '👛 Dinheiro / carteira', outra: '💼 Outra'};

// ---------- Sem conta aberta (modo nuvem) ----------
// Quem pede e-mail, senha e PIN é a tela de abertura (js/acesso.js), que cobre tudo. Aqui fica só o fundo.
Telas.entrar = {
  desenhar(main) { main.innerHTML = '<div class="abrindo"><i>R$</i><p>Entre para ver suas finanças</p></div>'; }
};

// Criar mais 12 meses das contas que se repetem (com desfazer)
window.Ajustes = {
  async continuarRepetindo() {
    const ate = U.somarMes(Calc.horizonte(), 12);
    try {
      const {antes, lancs} = await Calc.mudarHorizonte(ate);
      U.toast(`Repetindo até ${U.nomeMes(ate, 'ano')}: ${lancs.length} lançamentos criados`, async () => {
        await Banco.apagar(lancs.map(l => l.id));
        const recs = Banco.de('recorrente').map(r => ({...r, ultimo: r.ultimo > U.somarMes(ate, -12) ? U.somarMes(ate, -12) : r.ultimo}));
        await Banco.salvar(recs);
        if (antes) await Banco.salvar(antes); else await Banco.apagar([Calc.idConfig()]);
      });
    } catch (e) { U.toast('Erro: ' + e.message); }
    App.desenhar();
  }
};

// ---------- Peças da tela ----------
// Item que abre ali mesmo ao tocar. Fechado, mostra um resumo (e um aviso, se houver algo para conferir).
const abertos = () => new Set((U.pref('ajustes-abertos') || '').split(',').filter(Boolean));
const itemAbre = ({chave, icone, nome, resumo, aviso, corpo}) => {
  const ab = abertos().has(chave);
  return `<div class="aj${ab ? '' : ' fechado'}" data-sec="${chave}">
    <h4><button type="button" class="aj-topo" aria-expanded="${ab}" aria-controls="aj-${chave}">
      <span class="aj-ic" aria-hidden="true">${icone}</span>
      <span class="aj-txt"><b>${nome}</b><small>${resumo}</small></span>
      ${aviso ? `<span class="pill perto">${aviso}</span>` : ''}<span class="aj-seta" aria-hidden="true"></span>
    </button></h4>
    <div class="aj-corpo" id="aj-${chave}">${corpo}</div></div>`;
};
// Item com um botão só: não precisa abrir
const itemBotao = ({icone, nome, resumo, botao = ''}) => `<div class="aj aj-lin">
  <span class="aj-ic" aria-hidden="true">${icone}</span><span class="aj-txt"><b>${nome}</b><small>${resumo}</small></span>${botao}</div>`;
const grupo = (nome, itens) => `<h3 class="aj-tit">${nome}</h3><section class="caixa aj-grupo" aria-label="${nome}">${itens.filter(Boolean).join('')}</section>`;
const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const TEMAS = [['oceano', '🌊 Oceano'], ['classico', '🌲 Clássico']];

// ---------- A aba ----------
Telas.ajustes = {
  desenhar(main) {
    const hoje = U.hoje(), v = window.VERSAO, nuvem = Banco.modo === 'nuvem';

    // Contas e cartões
    const contas = Calc.contas(true), cartoes = Calc.cartoes(true);
    const guardadas = contas.filter(c => c.arquivada).length, guardados = cartoes.filter(k => k.arquivado).length;
    const listaContas = contas.map(c => `<div class="item" role="button" tabindex="0" data-conta="${c.id}" style="cursor:pointer"${c.arquivada ? ' title="Guardada"' : ''}>
      <div><div class="t" style="--cor:${Calc.corDe(c) || 'transparent'}${c.arquivada ? ';opacity:.5' : ''}"><span class="ponto"></span> ${esc(c.nome)}</div><div class="s">${TIPOS_CONTA[c.tipoConta] || ''}${c.arquivada ? ' · guardada' : ''}</div></div>
      <div class="v n">${U.dinheiro(Calc.saldoConta(c, hoje))}</div></div>`).join('') || '<p class="vazio">Nenhuma conta.</p>';
    const listaCartoes = cartoes.map(k => `<div class="item" role="button" tabindex="0" data-cartao="${k.id}" style="cursor:pointer">
      <div><div class="t" style="--cor:${Calc.corDe(k) || 'transparent'}${k.arquivado ? ';opacity:.5' : ''}"><span class="ponto"></span> ${esc(k.nome)}</div><div class="s">fecha dia ${k.fechamento} · vence dia ${k.vencimento}${k.arquivado ? ' · guardado' : ''}</div></div>
      <div class="v n">${k.limite ? `<small class="mut">limite</small> ${U.dinheiro(k.limite)}` : ''}</div></div>`).join('') || '<p class="vazio">Nenhum cartão.</p>';

    // Categorias, com quantos lançamentos cada uma tem
    const usoCat = new Map();
    for (const l of Calc.lancs()) if (l.cat) usoCat.set(l.cat, (usoCat.get(l.cat) || 0) + 1);
    const desp = Calc.categorias('despesa'), rece = Calc.categorias('receita');
    const cats = lista => `<div class="acoes" style="gap:6px">${lista.map(c => `<button type="button" class="pill" data-cat="${c.id}" style="height:30px;font-size:14px;cursor:pointer;border:1px solid var(--line)">${c.icone || ''} ${esc(c.nome)}${usoCat.get(c.id) ? ` <span class="mut" style="font-weight:500">${usoCat.get(c.id)}</span>` : ''}</button>`).join(' ')}</div>`;

    // O que se repete todo mês
    const parou = r => !!r.fim && r.fim < U.mesDe(hoje);
    const recs = Banco.de('recorrente').sort((a, b) => parou(a) - parou(b) || a.dia - b.dia);
    const ativas = recs.filter(r => !parou(r));
    // Outra conta que se repete com o mesmo valor, perto do mesmo dia, no mesmo lugar: provavelmente repetida
    const gemeaDe = r => parou(r) ? null : ativas.find(o => o !== r && o.natureza === r.natureza && Math.abs(o.valor - r.valor) < .01
      && Math.abs(o.dia - r.dia) <= 3 && (r.cartao ? o.cartao === r.cartao : o.conta === r.conta));
    const nGemeas = ativas.filter(gemeaDe).length;
    const mais12 = U.nomeMes(U.somarMes(Calc.horizonte(), 12), 'ano');
    const listaRecs = recs.map(r => {
      const g = gemeaDe(r);
      return `<div class="item" role="button" tabindex="0" data-rec="${r.id}" style="cursor:pointer${parou(r) ? ';opacity:.5' : ''}">
        <div><div class="t">${Calc.cat(r.cat).icone || ''} ${esc(r.nome || r.desc)}</div><div class="s">${g ? `<span class="pill perto" title="Mesmo valor e mesmo dia que “${esc(g.nome || g.desc)}”: apague uma das duas">⚠ parece repetida</span> ` : ''}dia ${r.dia} · ${esc(Calc.onde(r))}${r.fim ? ` · ${parou(r) ? 'parou em' : 'até'} ${U.nomeMes(r.fim, 'ano')}` : ''}</div></div>
        <div class="v n ${r.natureza === 'receita' ? 'entra' : ''}">${r.natureza === 'receita' ? '+' : ''}${U.dinheiro(r.valor)}</div></div>`;
    }).join('') || '<p class="vazio">Nada se repete ainda. Ao lançar o aluguel ou o salário, marque “Repete todo mês”.</p>';

    const tema = U.pref('tema') || 'oceano';
    const novidades = lista => `<ul class="aj-nov">${lista.map(([n, t]) => `<li><b>${esc(n)}</b> – ${esc(t)}</li>`).join('')}</ul>`;

    main.innerHTML = `
      <h2 class="tit">Ajustes</h2>
      ${grupo('Meu dinheiro', [
        itemAbre({chave: 'contas', icone: '🏛️', nome: 'Contas',
          resumo: contas.length ? qtd(contas.length - guardadas, 'conta', 'contas') + (guardadas ? ` · ${qtd(guardadas, 'guardada', 'guardadas')}` : '') : 'Comece por aqui: cadastre a conta do banco',
          corpo: `<div class="aj-acoes"><button class="bt peq" id="a-conta">＋ Conta</button><span class="mut">Toque numa conta para mudar.</span></div>${listaContas}`}),
        itemAbre({chave: 'cartoes', icone: '💳', nome: 'Cartões de crédito',
          resumo: cartoes.length ? qtd(cartoes.length - guardados, 'cartão', 'cartões') + (guardados ? ` · ${qtd(guardados, 'guardado', 'guardados')}` : '') : 'Nenhum cartão',
          corpo: `<div class="aj-acoes"><button class="bt peq" id="a-cartao">＋ Cartão</button><span class="mut">Toque num cartão para mudar.</span></div>${listaCartoes}`}),
        itemAbre({chave: 'categorias', icone: '🗂️', nome: 'Categorias', resumo: `${desp.length} de despesa · ${rece.length} de receita`,
          corpo: `<div class="aj-acoes"><button class="bt peq" id="a-cat">＋ Categoria</button><span class="mut">O número é quantos lançamentos ela tem.</span></div>
            <p class="aj-sub">Despesas</p>${cats(desp)}<p class="aj-sub">Receitas</p>${cats(rece)}`}),
        itemAbre({chave: 'repetem', icone: '🔁', nome: 'Repetem todo mês',
          resumo: ativas.length ? `${qtd(ativas.length, 'lançamento', 'lançamentos')} · criados até ${U.nomeMes(Calc.horizonte())}` : 'Aluguel, salário, assinaturas…',
          aviso: nGemeas ? `⚠ ${nGemeas}<span class="aj-pc"> para conferir</span>` : '',
          corpo: `<div class="aj-acoes"><button type="button" class="bt peq" id="a-rec-mais">＋ 12 meses (até ${mais12})</button></div>
            <p class="aj-nota">Para criar um, marque 🔁 num lançamento novo ou ao editar. Para parar, toque nele e escolha o último mês.</p>${listaRecs}`}),
        itemAbre({chave: 'regras', icone: '🏷️', nome: 'Nomes e regras', ...Regras.secao()})
      ])}
      ${grupo('Importar e guardar', [
        itemBotao({icone: '🏦', nome: 'Extratos e faturas', resumo: 'Arquivos do banco em CSV, OFX ou PDF', botao: '<button class="bt peq" id="a-extrato">Importar</button>'}),
        itemBotao({icone: '📂', nome: 'Planilha ou cópia de segurança', resumo: 'Traz de volta um Excel, a planilha antiga ou o JSON',
          botao: '<button class="bt peq" id="a-trazer">Importar</button><input id="a-arq" type="file" accept=".xlsx,.xls,.json" hidden>'}),
        itemBotao({icone: '📊', nome: 'Excel com os lançamentos', resumo: 'Dá para editar e importar de volta. Não mude a coluna ID: é ela que evita duplicar', botao: '<button class="bt peq" id="a-xlsx">Baixar</button>'}),
        itemBotao({icone: '💾', nome: 'Cópia de segurança', resumo: 'Tudo num arquivo JSON: contas, cartões, metas, lançamentos', botao: '<button class="bt peq" id="a-json">Baixar</button>'}),
        Pdfs.suportado && itemBotao({icone: '📄', nome: 'Pasta dos PDFs das faturas', resumo: Pdfs.nomePasta() ? `Pasta “${esc(Pdfs.nomePasta())}”, só neste computador` : 'Para o botão Ver PDF em Cartões; nada vai para a internet',
          botao: `<button class="bt peq" id="a-pdfs">${Pdfs.nomePasta() ? 'Trocar' : 'Escolher'}</button>`}),
        nuvem ? itemBotao({icone: '☁️', nome: 'Nuvem', resumo: `Conectado como ${esc(Banco.usuario || '')}`, botao: '<button class="bt peq" id="a-atualizar">Atualizar</button>'})
          : itemBotao({icone: '💻', nome: 'Guardado só neste navegador', resumo: 'Para usar em outro aparelho, baixe a cópia de segurança e importe lá, ou ligue a nuvem (veja o README)'})
      ])}
      ${grupo('Aplicativo', [
        itemAbre({chave: 'perfis', icone: '📒', nome: 'Perfis', ...Perfis.secao()}),
        nuvem && itemAbre({chave: 'acesso', icone: '🔒', nome: 'Senha e PIN', resumo: 'Travar, trocar o PIN ou a senha',
          corpo: `<div class="acoes"><button class="bt peq" id="a-travar">Travar agora</button><button class="bt peq" id="a-pin">Trocar o PIN</button><button class="bt peq" id="a-senha">Trocar a senha</button></div>
            <p class="aj-nota">O PIN vale só neste aparelho e é pedido ao abrir o app ou ao voltar depois de 2 minutos fora. A senha é a mesma da Minha Estante e dos Jogos. Para sair da conta, use o botão Sair no topo.</p>`}),
        itemAbre({chave: 'tema', icone: '🎨', nome: 'Tema de cores', resumo: (TEMAS.find(([k]) => k === tema) || TEMAS[0])[1].replace(/^\S+ /, ''),
          corpo: `<div class="seg" role="group" aria-label="Tema">${TEMAS.map(([k, n]) => `<button type="button" data-tema="${k}" aria-pressed="${tema === k}">${n}</button>`).join('')}</div>
            <p class="aj-nota">Oceano: azul, verde-água e verde. Clássico: o verde escuro de antes. Fica guardado neste aparelho.</p>`}),
        itemAbre({chave: 'versao', icone: 'ℹ️', nome: `Versão ${esc(v.numero)}`, resumo: `${esc(v.data)} · o que mudou`,
          corpo: `<div class="aj-acoes"><button class="bt peq" id="a-versao">Buscar versão nova</button></div>${novidades(v.novidades.slice(0, 3))}
            <details class="aj-mais"><summary>Ver todas as versões</summary>${novidades(v.novidades.slice(3))}</details>`})
      ])}`;

    // Toque no item para abrir ou fechar (o app lembra quais ficaram abertos)
    main.querySelectorAll('.aj-topo').forEach(b => b.onclick = () => {
      const s = b.closest('.aj'), ab = abertos(), abrir = s.classList.contains('fechado');
      abrir ? ab.add(s.dataset.sec) : ab.delete(s.dataset.sec);
      U.pref('ajustes-abertos', [...ab].join(','));
      s.classList.toggle('fechado', !abrir);
      b.setAttribute('aria-expanded', abrir);
    });
    $('a-rec-mais').onclick = () => Ajustes.continuarRepetindo();
    main.querySelectorAll('[data-tema]').forEach(b => b.onclick = () => { U.pref('tema', b.dataset.tema); App.aplicarTema(); App.desenhar(); });
    const abrirCom = (sel, fn) => main.querySelectorAll(sel).forEach(e => {
      e.onclick = () => fn(e);
      e.onkeydown = ev => { if (ev.key === 'Enter') fn(e); };
    });
    $('a-conta').onclick = () => formConta();
    $('a-cartao').onclick = () => Cartoes.form();
    $('a-cat').onclick = () => formCategoria();
    abrirCom('[data-conta]', e => formConta(Banco.pegar(e.dataset.conta)));
    abrirCom('[data-cartao]', e => Cartoes.form(Banco.pegar(e.dataset.cartao)));
    abrirCom('[data-cat]', e => formCategoria(Banco.pegar(e.dataset.cat)));
    abrirCom('[data-rec]', e => formRecorrente(Banco.pegar(e.dataset.rec)));
    Perfis.ligar(main);
    Regras.ligar(main);
    $('a-extrato').onclick = () => Bancos.abrir();
    if ($('a-pdfs')) $('a-pdfs').onclick = () => Pdfs.explicar();
    $('a-xlsx').onclick = () => Importar.exportarExcel().catch(e => U.toast('Erro: ' + e.message));
    $('a-json').onclick = () => Importar.exportarJSON();
    $('a-trazer').onclick = () => $('a-arq').click();
    $('a-arq').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) Importar.arquivo(f); };
    if ($('a-travar')) { $('a-travar').onclick = () => Acesso.travar(); $('a-pin').onclick = () => Acesso.trocarPin(); $('a-senha').onclick = () => Acesso.trocarSenha(); }
    if ($('a-atualizar')) $('a-atualizar').onclick = () => Banco.atualizar().then(() => U.toast('Atualizado')).catch(e => U.toast('Erro: ' + e.message));
    $('a-versao').onclick = async () => {
      try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch {}
      location.reload();
    };
  }
};

// Lista de cores para conta e cartão. "Automática" = pelo nome (Inter laranja, Nubank roxo)
const NOMES_COR = {laranja: '🟠 Laranja', roxo: '🟣 Roxo', azul: '🔵 Azul', verde: '🟢 Verde', vermelho: '🔴 Vermelho', amarelo: '🟡 Amarelo', rosa: '🩷 Rosa', cinza: '⚪ Cinza'};
const opcoesCor = window.opcoesCor = x => `<option value="">Automática${x?.nome && Calc.corDe({...x, cor: ''}) ? ' (pelo nome)' : ''}</option>` +
  Object.entries(NOMES_COR).map(([k, t]) => `<option value="${k}"${x?.cor === k ? ' selected' : ''}>${t}</option>`).join('');

// ---------- Conta ----------
// Em vez de pedir o "saldo inicial", pede o saldo de hoje (o que o banco mostra)
// e acerta o saldo inicial para que a conta bata.
function formConta(c) {
  const x = c || {tipoConta: 'corrente', saldoInicial: 0};
  const hoje = U.hoje();
  const atual = c ? Calc.saldoConta(c, hoje) : 0;
  Dlg.abrir({
    titulo: c ? 'Editar conta' : 'Nova conta',
    corpo: `<div class="campos">
      <label class="largo">Nome<input id="c-nome" value="${esc(x.nome || '')}" placeholder="Ex.: Nubank, Caixa, Carteira" autofocus></label>
      <label>Tipo<select id="c-tipo">${Object.entries(TIPOS_CONTA).map(([k, t]) => `<option value="${k}"${k === x.tipoConta ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Cor<select id="c-cor">${opcoesCor(x)}</select></label>
      <label>Saldo de hoje<input id="c-saldo" class="n" inputmode="decimal" value="${U.numero(atual)}"><span class="dica-c">O que o banco mostra agora. Pode ser negativo (-150,00)</span></label>
      ${c ? `<label class="check largo"><input type="checkbox" id="c-arq"${x.arquivada ? ' checked' : ''}> Guardar a conta (não uso mais: some das listas, mas o histórico fica)</label>` : ''}
    </div>`,
    salvar: async () => {
      const nome = Dlg.v('c-nome');
      if (!nome) throw new Error('Escreva o nome da conta');
      const saldo = U.lerValor(Dlg.v('c-saldo') || '0');
      if (isNaN(saldo)) throw new Error('Confira o saldo');
      const novo = {...x, id: x.id || U.novoId('c'), tipo: 'conta', nome, tipoConta: Dlg.v('c-tipo'), saldoInicial: U.cent((+x.saldoInicial || 0) + saldo - atual), cor: Dlg.v('c-cor')};
      if (!novo.cor) delete novo.cor;
      if (c) novo.arquivada = Dlg.v('c-arq');
      const antes = U.copia(c);
      await Banco.salvar(novo);
      U.toast(c ? 'Conta salva' : 'Conta criada', () => antes ? Banco.salvar(antes) : Banco.apagar(novo.id));
    },
    apagar: c && !Calc.lancs().some(l => l.conta === c.id || l.destino === c.id) && !Banco.de('recorrente').some(r => r.conta === c.id)
      ? async () => { const k = U.copia(c); await Banco.apagar(c.id); U.toast('Conta apagada', () => Banco.salvar(k)); } : null
  });
}

// ---------- Categoria ----------
function formCategoria(c) {
  const x = c || {natureza: 'despesa', icone: '📦'};
  const usados = c ? Calc.lancs().filter(l => l.cat === c.id) : [];
  const outras = c ? Calc.categorias(c.natureza).filter(o => o.id !== c.id) : [];
  Dlg.abrir({
    titulo: c ? 'Editar categoria' : 'Nova categoria',
    corpo: `<div class="campos">
      <label>Tipo<select id="g-nat"${c ? ' disabled' : ''}><option value="despesa"${x.natureza === 'despesa' ? ' selected' : ''}>Despesa</option><option value="receita"${x.natureza === 'receita' ? ' selected' : ''}>Receita</option></select></label>
      <label>Ícone<input id="g-icone" value="${esc(x.icone || '')}" maxlength="4" placeholder="um emoji"><span class="dica-c">No celular, use o teclado de emojis</span></label>
      <label class="largo">Nome<input id="g-nome" value="${esc(x.nome || '')}" autofocus></label>
      ${usados.length ? `<label class="largo">Ao apagar, passar os ${usados.length} lançamentos para<select id="g-mover">${outras.map(o => `<option value="${o.id}">${o.icone || ''} ${esc(o.nome)}</option>`).join('')}</select></label>` : ''}
    </div>`,
    salvar: async () => {
      const nome = Dlg.v('g-nome');
      if (!nome) throw new Error('Escreva o nome');
      const nat = c ? c.natureza : Dlg.v('g-nat');
      if (Calc.categorias(nat).some(o => o.id !== x.id && U.simples(o.nome) === U.simples(nome))) throw new Error('Já existe uma categoria com esse nome');
      const novo = {...x, id: x.id || U.novoId('k'), tipo: 'categoria', natureza: nat, nome, icone: Dlg.v('g-icone')};
      const antes = U.copia(c);
      await Banco.salvar(novo);
      U.toast('Categoria salva', () => antes ? Banco.salvar(antes) : Banco.apagar(novo.id));
    },
    apagar: c && (!usados.length || outras.length) ? async () => {
      const para = usados.length ? Dlg.v('g-mover') : '';
      const antes = [U.copia(c), ...usados.map(U.copia)];
      const recs = Banco.de('recorrente').filter(r => r.cat === c.id);
      antes.push(...recs.map(U.copia));
      const orc = Banco.pegar('o-' + c.id);
      if (orc) antes.push(U.copia(orc));
      await Banco.salvar([...usados.map(l => ({...l, cat: para})), ...recs.map(r => ({...r, cat: para}))]);
      await Banco.apagar([c.id, orc?.id].filter(Boolean));
      U.toast(usados.length ? `Categoria apagada; ${usados.length} lançamentos mudaram de categoria` : 'Categoria apagada', () => Banco.salvar(antes));
    } : null
  });
}

// ---------- O que se repete ----------
function formRecorrente(r) {
  const hoje = U.hoje();
  const pendentes = () => Calc.lancs().filter(l => l.rec === r.id && l.data >= hoje && (l.cartao || !l.pago));
  Dlg.abrir({
    titulo: '🔁 Repete todo mês',
    corpo: `<div class="campos">
      <label class="largo">Descrição<input id="r-desc" value="${esc(r.desc)}"></label>
      <label>Valor<input id="r-valor" class="n" inputmode="decimal" value="${U.numero(r.valor)}"></label>
      <label>Dia do mês<input id="r-dia" type="number" min="1" max="31" inputmode="numeric" value="${r.dia}"></label>
      <label>Categoria<select id="r-cat">${Calc.categorias(r.natureza).map(c => `<option value="${c.id}"${c.id === r.cat ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('')}</select></label>
      <label>Último mês<input id="r-fim" type="month" value="${r.fim || ''}"><span class="dica-c">Vazio = para sempre</span></label>
      <label class="check largo"><input type="checkbox" id="r-aplicar" checked> Mudar também os meses já criados que ainda não foram pagos (${pendentes().length})</label>
      <p class="largo mut" style="margin:0;font-size:13px">Começou em ${U.nomeMes(r.inicio)} · ${esc(Calc.onde(r))}. Apagar remove os meses futuros que ainda não foram pagos; os já pagos ficam.</p>
    </div>`,
    salvar: async () => {
      const valor = Dlg.dinheiro('r-valor'), dia = parseInt(Dlg.v('r-dia'));
      if (!(dia >= 1 && dia <= 31)) throw new Error('O dia precisa ser de 1 a 31');
      const fim = Dlg.v('r-fim');
      const novo = {...r, desc: Dlg.v('r-desc') || r.desc, valor, dia, cat: Dlg.v('r-cat'), fim};
      if (!fim) delete novo.fim;
      const antes = [U.copia(r)], depois = [novo], sai = [];
      if (Dlg.v('r-aplicar')) for (const l of pendentes()) {
        antes.push(U.copia(l));
        if (fim && U.mesDe(l.data) > fim) { sai.push(l.id); continue; }
        const nl = {...l, desc: novo.desc, valor, cat: novo.cat, data: U.diaDoMes(U.mesDe(l.data), dia)};
        if (l.cartao) { const k = Banco.pegar(l.cartao); if (k) nl.fatura = U.faturaDe(nl.data, k); }
        depois.push(nl);
      }
      await Banco.salvar(depois);
      await Banco.apagar(sai);
      // Voltou a repetir (tirou o último mês): cria o que falta
      const extra = Calc.gerarRecorrentes();
      if (extra.lancs.length) await Banco.salvar([...extra.lancs, ...extra.recs]);
      U.toast('Salvo', async () => { await Banco.apagar(extra.lancs.map(l => l.id)); await Banco.salvar(antes); });
    },
    apagar: async () => {
      const futuros = pendentes(), antes = [U.copia(r), ...futuros.map(U.copia)];
      // Os lançamentos que ficam (já pagos) perdem a ligação
      const ficam = Calc.lancs().filter(l => l.rec === r.id && !futuros.includes(l));
      antes.push(...ficam.map(U.copia));
      await Banco.salvar(ficam.map(l => { const n = {...l}; delete n.rec; return n; }));
      await Banco.apagar([r.id, ...futuros.map(l => l.id)]);
      U.toast(`Parou de repetir${futuros.length ? ` (${futuros.length} meses futuros apagados)` : ''}`, () => Banco.salvar(antes));
    }
  });
}
}
