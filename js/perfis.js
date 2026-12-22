// Perfis: cadernos separados (ex.: "Controle Novo" e "Controle Real").
// Cada perfil tem as próprias contas, cartões, categorias, lançamentos, orçamento e metas.
// Botão no topo para trocar; em Ajustes, criar, renomear e apagar.
{
const P = window.Perfis = {};

async function abrir(id) {
  await Banco.trocarPerfil(id);
  App.filtro = {};
  Dlg.fechar();
  U.toast(`Perfil aberto: ${Banco.nomePerfil()}`);
  App.desenhar();
}

// Janela do botão do topo: lista os perfis para trocar
P.escolher = function () {
  Dlg.abrir({
    titulo: '📒 Perfis',
    corpo: `<div style="display:grid;gap:8px">
      ${Banco.perfis.map(p => `<button type="button" class="bt" data-abrir="${p.id}" style="justify-content:space-between;height:48px${p.id === Banco.perfil ? ';border-color:var(--acento)' : ''}">
        <span>📒 ${esc(p.nome)}</span>${p.id === Banco.perfil ? '<span class="pill ok">aberto</span>' : '<span class="mut">abrir ›</span>'}</button>`).join('')}
      <p class="mut" style="margin:4px 0 0;font-size:13px">Cada perfil é um caderno separado. Para criar, renomear ou apagar, vá em <a href="#ajustes" id="pf-ajustes">Ajustes → Perfis</a>.</p>
    </div>`,
    aoAbrir(c) {
      c.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => b.dataset.abrir === Banco.perfil ? Dlg.fechar() : abrir(b.dataset.abrir));
      $('pf-ajustes').onclick = () => Dlg.fechar();
    }
  });
};

// O item Perfis em Ajustes: o resumo (fechado) e o que aparece ao abrir
P.secao = () => ({
  resumo: `Aberto: ${esc(Banco.nomePerfil())}${Banco.perfis.length > 1 ? ` · ${Banco.perfis.length} perfis` : ''}`,
  corpo: `<div class="aj-acoes"><button class="bt peq" id="pf-novo">＋ Novo perfil</button></div>
  ${Banco.perfis.map(p => `<div class="item"><div><div class="t">📒 ${esc(p.nome)}</div>
      <div class="s">${p.id === Banco.perfil ? '<span class="pill ok">aberto agora</span>' : ''}</div></div>
    <div class="acoes" style="grid-column:auto;margin:0;flex-wrap:nowrap">
      ${p.id === Banco.perfil ? '' : `<button class="bt peq" data-pf-abrir="${p.id}">Abrir</button>`}
      <button class="bt peq" data-pf-nome="${p.id}">✏️ Renomear</button>
      ${p.id === Banco.perfil ? '' : `<button class="bt peq perigo" data-pf-apagar="${p.id}">🗑</button>`}
    </div></div>`).join('')}
  <p class="aj-nota">Cada perfil é um caderno separado, com as próprias contas e lançamentos. O botão 📒 no topo troca de perfil.</p>`
});

P.ligar = function (main) {
  $('pf-novo').onclick = () => formNovo();
  main.querySelectorAll('[data-pf-abrir]').forEach(b => b.onclick = () => abrir(b.dataset.pfAbrir));
  main.querySelectorAll('[data-pf-nome]').forEach(b => b.onclick = () => formNome(b.dataset.pfNome));
  main.querySelectorAll('[data-pf-apagar]').forEach(b => b.onclick = () => formApagar(b.dataset.pfApagar));
};

// Novo perfil: copia de outro perfil as categorias, as contas e cartões (vazios, com as cores)
// e o dicionário "descrição → categoria". Lançamentos, orçamento e metas não vêm.
function formNovo() {
  Dlg.abrir({
    titulo: '＋ Novo perfil',
    corpo: `<div class="campos">
      <label class="largo">Nome<input id="pf-n" placeholder="Ex.: Controle Real" autofocus></label>
      <label class="largo">Copiar de<select id="pf-de"><option value="">— nada (começa com as categorias padrão) —</option>
        ${Banco.perfis.map(p => `<option value="${p.id}"${p.id === Banco.perfil ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
        <span class="dica-c">Copia as categorias, as contas e os cartões (vazios, com as cores) e o que você já classificou
        (“Edp” é Contas da casa…), para adivinhar as categorias. Lançamentos, orçamento e metas não são copiados.</span></label>
      <label class="check largo"><input type="checkbox" id="pf-abrir" checked> Abrir o perfil novo agora</label>
    </div>`,
    textoSalvar: 'Criar perfil',
    salvar: async () => {
      const nome = Dlg.v('pf-n');
      if (!nome) throw new Error('Escreva o nome do perfil');
      if (Banco.perfis.some(p => U.simples(p.nome) === U.simples(nome))) throw new Error('Já existe um perfil com esse nome');
      const de = Dlg.v('pf-de');
      const itens = de ? copia(await Banco.itensDoPerfil(de)) : Calc.itensIniciais();
      const p = await Banco.criarPerfil(nome, itens);
      if (Dlg.v('pf-abrir')) { await Banco.trocarPerfil(p.id); App.filtro = {}; }
      U.toast(`Perfil “${nome}” criado${de ? ` com ${itens.filter(x => x.tipo === 'categoria').length} categorias e ${itens.filter(x => x.tipo === 'conta').length} contas` : ''}`);
    }
  });
}

// Monta os itens do perfil novo a partir dos de outro (com ids novos, ligando tudo de novo)
function copia(origem) {
  const novoId = {}, ids = (x, p) => (novoId[x.id] = U.novoId(p));
  const saida = [];
  for (const c of origem.filter(x => x.tipo === 'categoria')) saida.push({...c, id: ids(c, 'k')});
  for (const c of origem.filter(x => x.tipo === 'conta')) saida.push({id: ids(c, 'c'), tipo: 'conta', nome: c.nome, tipoConta: c.tipoConta, saldoInicial: 0, ...(c.cor ? {cor: c.cor} : {}), ...(c.arquivada ? {arquivada: true} : {})});
  for (const k of origem.filter(x => x.tipo === 'cartao')) {
    const n = {...k, id: ids(k, 'k')};
    if (k.contaPag) n.contaPag = novoId[k.contaPag] || '';
    saida.push(n);
  }
  const lancs = origem.filter(x => x.tipo === 'lanc');
  const antigas = origem.find(x => x.tipo === 'dicionario')?.regras || [];
  const regras = [...antigas, ...Calc.dicionario(lancs)]
    .map(([desc, cat, nat]) => [desc, novoId[cat], nat]).filter(r => r[1]);
  if (regras.length) saida.push({id: 'dicionario', tipo: 'dicionario', regras});
  return saida;
}

function formNome(id) {
  Dlg.abrir({
    titulo: '✏️ Renomear perfil',
    corpo: `<label>Nome<input id="pf-n" value="${esc(Banco.nomePerfil(id))}" autofocus></label>`,
    salvar: async () => {
      const nome = Dlg.v('pf-n');
      if (!nome) throw new Error('Escreva o nome');
      const antes = Banco.nomePerfil(id);
      await Banco.renomearPerfil(id, nome);
      U.toast('Perfil renomeado', () => Banco.renomearPerfil(id, antes));
    }
  });
}

// Apagar não tem Desfazer: pede para marcar a caixinha. Sugere baixar a cópia antes.
function formApagar(id) {
  Dlg.abrir({
    titulo: '🗑 Apagar perfil',
    corpo: `<div style="display:grid;gap:10px">
      <p style="margin:0">Apagar o perfil <b>${esc(Banco.nomePerfil(id))}</b> e <b>todos os dados dele</b> (contas, lançamentos, metas…)?
      Isto <b>não tem Desfazer</b>. Se quiser guardar, abra o perfil e baixe a cópia de segurança (JSON) antes.</p>
      <label class="check"><input type="checkbox" id="pf-certeza"> Sim, apagar este perfil</label></div>`,
    textoSalvar: 'Apagar',
    salvar: async () => {
      if (!Dlg.v('pf-certeza')) throw new Error('Marque a caixinha para confirmar');
      const nome = Banco.nomePerfil(id);
      await Banco.apagarPerfil(id);
      U.toast(`Perfil “${nome}” apagado`);
    }
  });
}
}
