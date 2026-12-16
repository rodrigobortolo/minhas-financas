// Nome legível e regras.
//
// Cada lançamento guarda a descrição como veio do banco (desc) e pode ter um nome mais fácil de ler (nome).
// O app mostra o nome; a descrição do banco continua guardada (aparece ao abrir o lançamento e na busca).
//
// Regra = "quando a descrição do banco tiver este texto, use este nome (e esta categoria)".
//   {id, tipo:'regra', chave, nome, cat, natureza}   chave = texto simplificado (sem acento, minúsculo)
// As regras valem nas próximas importações e podem ser aplicadas de novo aos lançamentos que já existem.
{
const R = window.Regras = {};

// Texto só com letras e números, com espaço nas pontas (para achar palavras inteiras)
const norm = s => ' ' + U.simples(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
R.norm = s => norm(s).trim();

// Nome que aparece na lista
R.titulo = l => l.nome || l.desc || Calc.cat(l.cat).nome;

// Sugere a chave a partir da descrição do banco: o nome da loja ou da pessoa,
// sem o começo padrão do banco ("Compra no débito - ", "Pix enviado"…)
R.chave = function (desc) {
  desc = Bancos._limpar(desc);
  const comeco = Bancos._chave(desc).split('|')[0].trim();
  const p = R.norm(desc).split(' ').filter(Boolean);
  const n = comeco ? comeco.split(' ').length : 0;
  const resto = p.slice(n, n + (n ? 3 : 4));
  return (resto.length ? resto : p.slice(0, 4)).join(' ');
};

R.lista = () => Banco.de('regra').sort((a, b) => (a.nome || a.chave).localeCompare(b.nome || b.chave));

// A regra vale para este lançamento?
R.casa = (r, l) => !!r.chave && (!r.natureza || r.natureza === l.natureza) && norm(l.desc).includes(' ' + R.norm(r.chave) + ' ');

// Regra que vale para uma descrição (a de chave mais comprida ganha: "uber eats" antes de "uber")
R.achar = function (desc, natureza) {
  const d = norm(desc);
  return R.lista().filter(r => r.chave && (!r.natureza || r.natureza === natureza) && d.includes(' ' + R.norm(r.chave) + ' '))
    .sort((a, b) => b.chave.length - a.chave.length)[0] || null;
};

// O que muda nos lançamentos que já existem se a regra for aplicada: [{antes, depois}]
R.mudancas = function (r) {
  const out = [];
  for (const l of Calc.lancs()) {
    if (l.natureza !== 'despesa' && l.natureza !== 'receita') continue;
    if (!R.casa(r, l) || R.achar(l.desc, l.natureza)?.id !== r.id) continue;   // outra regra mais específica ganha
    const depois = {...l};
    if (r.nome) depois.nome = r.nome; else delete depois.nome;
    if (r.cat && Banco.pegar(r.cat)?.natureza === l.natureza) depois.cat = r.cat;
    if (depois.nome !== l.nome || depois.cat !== l.cat) out.push({antes: U.copia(l), depois});
  }
  return out;
};

// Grava a regra e aplica nos lançamentos que já existem (com desfazer)
R.gravar = async function (r, regraAntes) {
  // R.mudancas olha as regras gravadas: grava primeiro
  await Banco.salvar(r);
  const m = R.mudancas(r);
  if (m.length) await Banco.salvar(m.map(x => x.depois));
  U.toast(`Regra salva${m.length ? `: ${m.length} lançamentos mudaram` : ''}`, async () => {
    if (regraAntes) await Banco.salvar(regraAntes); else await Banco.apagar([r.id]);
    if (m.length) await Banco.salvar(m.map(x => x.antes));
  });
};

// ---------- Ajustes: a lista de regras ----------
R.secao = function () {
  const regras = R.lista();
  const conta = new Map();
  for (const l of Calc.lancs()) { if (l.natureza !== 'despesa' && l.natureza !== 'receita') continue; const r = R.achar(l.desc, l.natureza); if (r) conta.set(r.id, (conta.get(r.id) || 0) + 1); }
  const semNome = Calc.lancs().filter(l => l.fitid && !l.nome && (l.natureza === 'despesa' || l.natureza === 'receita')).length;
  return `<section class="caixa largo">
    <h3>🏷️ Nomes e regras <button class="bt peq" id="rg-nova">＋ Regra</button></h3>
    <p class="mut" style="margin:0 0 8px;font-size:13px">Quando a descrição do banco tiver o texto da regra, o lançamento ganha o nome (e a categoria) da regra. A descrição do banco continua guardada.
      ${semNome ? `Ainda há ${semNome} lançamentos importados sem nome.` : ''}</p>
    ${regras.length ? `<div class="regras">${regras.map(r => `<div class="item" role="button" tabindex="0" data-regra="${r.id}" style="cursor:pointer">
      <div><div class="t">${r.cat ? (Calc.cat(r.cat).icone || '') + ' ' : ''}${esc(r.nome || '(sem nome, só categoria)')}</div>
      <div class="s">contém “${esc(r.chave)}”${r.cat ? ` · ${esc(Calc.cat(r.cat).nome)}` : ''}${r.natureza === 'receita' ? ' · receita' : ''}</div></div>
      <div class="v n mut" style="font-size:13px">${conta.get(r.id) || 0} lanç.</div></div>`).join('')}</div>`
      : '<p class="vazio">Nenhuma regra ainda. Abra um lançamento importado, escreva um nome e marque “usar nos parecidos”, ou dê nomes na tela de importação.</p>'}
  </section>`;
};
R.ligar = function (main) {
  $('rg-nova').onclick = () => R.form();
  main.querySelectorAll('[data-regra]').forEach(e => {
    e.onclick = () => R.form(Banco.pegar(e.dataset.regra));
    e.onkeydown = ev => { if (ev.key === 'Enter') R.form(Banco.pegar(e.dataset.regra)); };
  });
};

// Formulário da regra. `base` = valores para começar (ex.: vindo de um lançamento)
R.form = function (r, base = {}) {
  const x = r ? U.copia(r) : {natureza: 'despesa', ...base};
  const opcoes = nat => `<option value="">— não mudar a categoria —</option>` + Calc.categorias(nat).map(c => `<option value="${c.id}"${c.id === x.cat ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('');
  Dlg.abrir({
    titulo: r ? 'Editar regra' : 'Nova regra',
    corpo: `<div class="campos">
      <label class="largo">Quando a descrição do banco tiver<input id="rg-chave" value="${esc(x.chave || '')}" placeholder="Ex.: mercado dia" autocomplete="off"></label>
      <label class="largo">Mostrar com o nome<input id="rg-nome" value="${esc(x.nome || '')}" placeholder="Ex.: Mercado Dia" autocomplete="off"></label>
      <label>Tipo<select id="rg-nat"><option value="despesa"${x.natureza !== 'receita' ? ' selected' : ''}>Despesa</option><option value="receita"${x.natureza === 'receita' ? ' selected' : ''}>Receita</option></select></label>
      <label>Categoria<select id="rg-cat">${opcoes(x.natureza === 'receita' ? 'receita' : 'despesa')}</select></label>
      <p class="largo mut" id="rg-prev" style="margin:0;font-size:13px"></p>
    </div>`,
    aoAbrir() {
      const prev = () => {
        const t = {...x, id: x.id || '_novo', chave: R.norm($('rg-chave').value), natureza: $('rg-nat').value};
        const iguais = t.chave ? Calc.lancs().filter(l => R.casa(t, l)) : [];
        const ex = [...new Set(iguais.map(l => l.desc))].slice(0, 3);
        $('rg-prev').innerHTML = t.chave ? `${iguais.length} lançamentos têm esse texto${ex.length ? `, por exemplo: ${ex.map(d => `“${esc(d)}”`).join(', ')}` : ''}.` : '';
      };
      $('rg-chave').oninput = prev;
      $('rg-nat').onchange = () => { $('rg-cat').innerHTML = opcoes($('rg-nat').value); prev(); };
      prev();
    },
    salvar: async () => {
      const chave = R.norm(Dlg.v('rg-chave'));
      if (chave.length < 3) throw new Error('Escreva pelo menos 3 letras do texto do banco');
      const nome = Dlg.v('rg-nome').trim(), cat = Dlg.v('rg-cat');
      if (!nome && !cat) throw new Error('Escreva o nome ou escolha a categoria');
      const outra = Banco.de('regra').find(o => o.id !== x.id && o.chave === chave && (o.natureza || 'despesa') === Dlg.v('rg-nat'));
      if (outra) throw new Error(`Já existe uma regra para “${chave}” (${outra.nome || 'sem nome'})`);
      const nova = {...x, id: x.id || U.novoId('g'), tipo: 'regra', chave, nome, cat, natureza: Dlg.v('rg-nat')};
      await R.gravar(nova, r ? U.copia(r) : null);
    },
    apagar: r ? async () => {
      // Apagar a regra não muda os lançamentos (eles continuam com o nome que já têm)
      const copia = U.copia(r);
      await Banco.apagar([r.id]);
      U.toast('Regra apagada (os lançamentos continuam com o nome)', () => Banco.salvar(copia));
    } : null
  });
};
}
