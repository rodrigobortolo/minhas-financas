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

// Condições extras da regra (opcionais): só em alguns dias do mês e/ou numa faixa de valor.
// Ex.: "flash" do dia 1 ao 10 → Flash - ADTO; "flash" do dia 25 ao 5 (passa a virada do mês) → Flash - PGTO
const temCond = r => !!(+r.diaDe || +r.diaAte || +r.valMin || +r.valMax);
R.temCondicao = temCond;
function condOk(r, l) {
  if (!temCond(r)) return true;
  if (!l?.data) return false;
  if (+r.diaDe || +r.diaAte) {
    const d = +l.data.slice(8, 10), a = +r.diaDe || 1, b = +r.diaAte || 31;
    if (a <= b ? (d < a || d > b) : (d < a && d > b)) return false;
  }
  const v = +l.valor || 0;
  if (+r.valMin && v < +r.valMin - .005) return false;
  if (+r.valMax && v > +r.valMax + .005) return false;
  return true;
}
// Texto das condições ("dia 1 a 10 · de R$ 1.000 a R$ 1.500")
R.textoCond = r => [(+r.diaDe || +r.diaAte) ? `dia ${+r.diaDe || 1} a ${+r.diaAte || 31}` : '',
  +r.valMin && +r.valMax ? `de ${U.dinheiro(r.valMin)} a ${U.dinheiro(r.valMax)}` : +r.valMin ? `a partir de ${U.dinheiro(r.valMin)}` : +r.valMax ? `até ${U.dinheiro(r.valMax)}` : ''].filter(Boolean).join(' · ');
const mesmaCond = (a, b) => ['diaDe', 'diaAte', 'valMin', 'valMax'].every(k => (+a[k] || 0) === (+b[k] || 0));
R.mesmaCond = mesmaCond;

// A regra vale para este lançamento? (l: {desc, natureza, data, valor})
R.casa = (r, l) => !!r.chave && (!r.natureza || r.natureza === l.natureza) && norm(l.desc).includes(' ' + R.norm(r.chave) + ' ') && condOk(r, l);

// Regra que vale para uma descrição (a de chave mais comprida ganha: "uber eats" antes de "uber")
// Com condições (dia/valor), só vale quando o lançamento é passado (l) e ganha das regras sem condição
R.achar = function (desc, natureza, l) {
  const d = norm(desc);
  return R.lista().filter(r => r.chave && (!r.natureza || r.natureza === natureza) && d.includes(' ' + R.norm(r.chave) + ' ') && condOk(r, l))
    .sort((a, b) => temCond(b) - temCond(a) || b.chave.length - a.chave.length)[0] || null;
};

// O que muda nos lançamentos que já existem se a regra for aplicada: [{antes, depois}]
R.mudancas = function (r) {
  const out = [];
  for (const l of Calc.lancs()) {
    if (l.natureza !== 'despesa' && l.natureza !== 'receita' && l.natureza !== 'transf') continue;
    if (!R.casa(r, l) || R.achar(l.desc, l.natureza, l)?.id !== r.id) continue;   // outra regra mais específica ganha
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
  for (const l of Calc.lancs()) { if (l.natureza === 'fatura') continue; const r = R.achar(l.desc, l.natureza, l); if (r) conta.set(r.id, (conta.get(r.id) || 0) + 1); }
  const semNome = Calc.lancs().filter(l => l.fitid && !l.nome && (l.natureza === 'despesa' || l.natureza === 'receita')).length;
  return {
    resumo: `${regras.length ? `${regras.length} ${regras.length === 1 ? 'regra' : 'regras'}` : 'Nenhuma regra'}${semNome ? ` · ${semNome.toLocaleString('pt-BR')} ${semNome === 1 ? 'lançamento' : 'lançamentos'} sem nome` : ''}`,
    corpo: `<div class="aj-acoes"><button class="bt peq" id="rg-nova">＋ Regra</button><button class="bt peq" id="rg-lote">✏️ Renomear em lote</button></div>
    <p class="aj-nota">Quando a descrição do banco tiver o texto da regra, o lançamento ganha o nome (e a categoria) da regra. A descrição do banco continua guardada.</p>
    ${regras.length ? `<div class="regras">${regras.map(r => `<div class="item" role="button" tabindex="0" data-regra="${r.id}" style="cursor:pointer">
      <div><div class="t">${r.cat ? (Calc.cat(r.cat).icone || '') + ' ' : ''}${esc(r.nome || '(sem nome, só categoria)')}</div>
      <div class="s">contém “${esc(r.chave)}”${temCond(r) ? ` · ${R.textoCond(r)}` : ''}${r.cat ? ` · ${esc(Calc.cat(r.cat).nome)}` : ''}${r.natureza === 'receita' ? ' · receita' : ''}</div></div>
      <div class="v n mut" style="font-size:13px">${conta.get(r.id) || 0} lanç.</div></div>`).join('')}</div>`
      : '<p class="vazio">Nenhuma regra ainda. Abra um lançamento importado, escreva um nome e marque “usar nos parecidos”, ou dê nomes na tela de importação.</p>'}`
  };
};
R.ligar = function (main) {
  $('rg-nova').onclick = () => R.form();
  $('rg-lote').onclick = () => R.lote();
  main.querySelectorAll('[data-regra]').forEach(e => {
    e.onclick = () => R.form(Banco.pegar(e.dataset.regra));
    e.onkeydown = ev => { if (ev.key === 'Enter') R.form(Banco.pegar(e.dataset.regra)); };
  });
};

// Formulário da regra. `base` = valores para começar (ex.: vindo de um lançamento)
R.form = function (r, base = {}) {
  const x = r ? U.copia(r) : {natureza: 'despesa', ...base};
  const num = id => { const v = U.lerValor($(id)?.value || ''); return isNaN(v) ? 0 : Math.abs(v); };
  const cond = () => ({diaDe: Math.min(31, parseInt($('rg-dia1')?.value) || 0), diaAte: Math.min(31, parseInt($('rg-dia2')?.value) || 0), valMin: num('rg-v1'), valMax: num('rg-v2')});
  const opcoes = nat => `<option value="">— não mudar a categoria —</option>` + Calc.categorias(nat).map(c => `<option value="${c.id}"${c.id === x.cat ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('');
  Dlg.abrir({
    titulo: r ? 'Editar regra' : 'Nova regra',
    corpo: `<div class="campos">
      <label class="largo">Quando a descrição do banco tiver<input id="rg-chave" value="${esc(x.chave || '')}" placeholder="Ex.: mercado dia" autocomplete="off"></label>
      <label class="largo">Mostrar com o nome<input id="rg-nome" value="${esc(x.nome || '')}" placeholder="Ex.: Mercado Dia" autocomplete="off"></label>
      <label>Tipo<select id="rg-nat"><option value="despesa"${x.natureza !== 'receita' && x.natureza !== 'transf' ? ' selected' : ''}>Despesa</option><option value="receita"${x.natureza === 'receita' ? ' selected' : ''}>Receita</option><option value="transf"${x.natureza === 'transf' ? ' selected' : ''}>Transferência / investimento (só o nome)</option></select></label>
      <label>Categoria<select id="rg-cat">${opcoes(x.natureza || 'despesa')}</select></label>
      <div class="largo caixa-sub"><b style="font-size:13px">Só quando (opcional)</b>
        <div class="campos" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <label>Do dia<input id="rg-dia1" type="number" min="1" max="31" inputmode="numeric" value="${+x.diaDe || ''}"></label>
          <label>Ao dia<input id="rg-dia2" type="number" min="1" max="31" inputmode="numeric" value="${+x.diaAte || ''}"></label>
          <label>Valor de<input id="rg-v1" inputmode="decimal" value="${+x.valMin ? U.numero(x.valMin) : ''}"></label>
          <label>Valor até<input id="rg-v2" inputmode="decimal" value="${+x.valMax ? U.numero(x.valMax) : ''}"></label>
        </div>
        <span class="dica-c">Para separar o mesmo texto do banco em nomes diferentes: ex. Flash do dia 1 ao 10 = "Flash - ADTO", do dia 25 ao 5 = "Flash - PGTO". Dia 25 a 5 passa pela virada do mês.</span>
      </div>
      <p class="largo mut" id="rg-prev" style="margin:0;font-size:13px"></p>
    </div>`,
    aoAbrir() {
      const prev = () => {
        const t = {...x, id: x.id || '_novo', chave: R.norm($('rg-chave').value), natureza: $('rg-nat').value, ...cond()};
        const iguais = t.chave ? Calc.lancs().filter(l => R.casa(t, l)) : [];
        const ex = [...new Set(iguais.map(l => l.desc))].slice(0, 3);
        $('rg-prev').innerHTML = t.chave ? `${iguais.length} lançamentos têm esse texto${ex.length ? `, por exemplo: ${ex.map(d => `“${esc(d)}”`).join(', ')}` : ''}.` : '';
      };
      $('rg-chave').oninput = prev;
      ['rg-dia1', 'rg-dia2', 'rg-v1', 'rg-v2'].forEach(id => $(id).oninput = prev);
      $('rg-nat').onchange = () => { $('rg-cat').innerHTML = opcoes($('rg-nat').value); prev(); };
      prev();
    },
    salvar: async () => {
      const chave = R.norm(Dlg.v('rg-chave'));
      if (chave.length < 3) throw new Error('Escreva pelo menos 3 letras do texto do banco');
      const nome = Dlg.v('rg-nome').trim(), cat = Dlg.v('rg-cat');
      if (!nome && !cat) throw new Error('Escreva o nome ou escolha a categoria');
      const c = cond();
      const outra = Banco.de('regra').find(o => o.id !== x.id && o.chave === chave && (o.natureza || 'despesa') === Dlg.v('rg-nat') && mesmaCond(o, c));
      if (outra) throw new Error(`Já existe uma regra para “${chave}”${temCond(c) ? ' com essas condições' : ''} (${outra.nome || 'sem nome'})`);
      const nova = {...x, id: x.id || U.novoId('g'), tipo: 'regra', chave, nome, cat, natureza: Dlg.v('rg-nat'), ...c};
      for (const k of ['diaDe', 'diaAte', 'valMin', 'valMax']) if (!nova[k]) delete nova[k];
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

// ---------- Renomear em lote ----------
// Busca um texto, mostra os lançamentos numa tabela e deixa trocar o nome (e a categoria) de vários de uma vez.
// "Marcar" ajuda a escolher pelo dia do mês e pelo valor (ex.: os Flash perto do dia 15 = ADTO).
R.lote = function (busca = '') {
  let lista = [];
  const procurar = txt => {
    const b = U.simples(txt).trim();
    lista = b.length < 2 ? [] : Calc.lancs().filter(l => (l.natureza === 'despesa' || l.natureza === 'receita' || l.natureza === 'transf')
      && U.simples(`${l.desc} ${l.nome || ''}`).includes(b)).sort((a, b) => a.data < b.data ? 1 : -1).slice(0, 400);
  };
  const catOpts = (nat, sel) => `<option value="">— não mudar —</option>` + Calc.categorias(nat).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${c.icone || ''} ${esc(c.nome)}</option>`).join('');
  const tabela = () => lista.length ? `<table class="tabela" style="font-size:13px"><thead><tr><th><input type="checkbox" id="lt-todos" aria-label="Marcar todos"></th><th>Data</th><th>Valor</th><th style="text-align:left">Nome (como quer ver)</th><th style="text-align:left">Do banco</th></tr></thead><tbody>
    ${lista.map((l, i) => `<tr><td><input type="checkbox" data-lt="${i}" aria-label="Marcar"></td><td>${U.dataBR(l.data)}</td>
      <td class="n ${l.natureza === 'receita' ? 'entra' : 'sai'}">${U.dinheiro(l.valor)}</td>
      <td style="text-align:left"><input data-ltn="${i}" value="${esc(l.nome || '')}" placeholder="${esc(Regras.titulo(l))}" style="height:32px;min-width:150px;width:100%"></td>
      <td style="text-align:left;white-space:normal;max-width:260px" class="mut">${esc(l.desc)} · ${esc(Calc.onde(l))}${l.cat ? ' · ' + esc(Calc.cat(l.cat).nome) : ''}</td></tr>`).join('')}</tbody></table>`
    : '<p class="vazio">Escreva pelo menos 2 letras para procurar.</p>';
  Dlg.abrir({
    titulo: '✏️ Renomear em lote',
    largo: true,
    textoSalvar: 'Salvar nomes',
    corpo: `<div style="display:grid;gap:10px">
      <input id="lt-busca" type="search" placeholder="Procurar na descrição ou no nome (ex.: flash, intercel)" value="${esc(busca)}" autocomplete="off" style="height:40px">
      <div class="caixa-sub" style="gap:6px"><b style="font-size:13px">Marcar pelo dia e pelo valor</b>
        <div class="acoes" style="gap:6px">dia <input id="lt-d1" type="number" min="1" max="31" style="width:64px;height:34px"> a <input id="lt-d2" type="number" min="1" max="31" style="width:64px;height:34px">
          valor <input id="lt-v1" inputmode="decimal" placeholder="de" style="width:90px;height:34px"> a <input id="lt-v2" inputmode="decimal" placeholder="até" style="width:90px;height:34px">
          <button type="button" class="bt peq" id="lt-marcar">Marcar</button><span class="mut" id="lt-n" style="font-size:13px"></span></div></div>
      <div class="acoes" style="gap:6px"><input id="lt-nome" placeholder="Nome para os marcados (ex.: Flash - ADTO)" style="height:36px;flex:1 1 220px">
        <select id="lt-cat" style="height:36px;max-width:200px"></select>
        <button type="button" class="bt peq forte" id="lt-aplicar">Dar aos marcados</button></div>
      <label class="check"><input type="checkbox" id="lt-regra"> 🏷️ Criar também uma regra (texto + dias + valores acima) para os próximos que vierem do banco</label>
      <div class="previa" id="lt-tab" style="max-height:48vh"></div>
    </div>`,
    aoAbrir() {
      const desenhar = () => {
        procurar($('lt-busca').value);
        $('lt-tab').innerHTML = tabela();
        const nat = lista.some(l => l.natureza === 'receita') && !lista.some(l => l.natureza === 'despesa') ? 'receita' : 'despesa';
        $('lt-cat').innerHTML = catOpts(nat);
        const conta = () => { $('lt-n').textContent = `${document.querySelectorAll('[data-lt]:checked').length} de ${lista.length} marcados`; };
        document.querySelectorAll('[data-lt]').forEach(c => c.onchange = conta);
        if ($('lt-todos')) $('lt-todos').onchange = e => { document.querySelectorAll('[data-lt]').forEach(c => c.checked = e.target.checked); conta(); };
        conta();
      };
      let espera;
      $('lt-busca').oninput = () => { clearTimeout(espera); espera = setTimeout(desenhar, 250); };
      const n = id => { const v = U.lerValor($(id).value || ''); return isNaN(v) ? 0 : Math.abs(v); };
      $('lt-marcar').onclick = () => {
        const r = {chave: 'x', diaDe: parseInt($('lt-d1').value) || 0, diaAte: parseInt($('lt-d2').value) || 0, valMin: n('lt-v1'), valMax: n('lt-v2')};
        document.querySelectorAll('[data-lt]').forEach(c => { c.checked = condOk(r, lista[+c.dataset.lt]); });
        $('lt-n').textContent = `${document.querySelectorAll('[data-lt]:checked').length} de ${lista.length} marcados`;
      };
      $('lt-aplicar').onclick = () => {
        const nome = $('lt-nome').value.trim(), cat = $('lt-cat').value;
        if (!nome && !cat) return U.toast('Escreva o nome ou escolha a categoria');
        document.querySelectorAll('[data-lt]:checked').forEach(c => {
          const i = +c.dataset.lt;
          if (nome) document.querySelector(`[data-ltn="${i}"]`).value = nome;
          if (cat) lista[i]._cat = cat;
        });
        U.toast('Nome colocado nos marcados. Confira e toque em Salvar nomes');
      };
      desenhar();
    },
    salvar: async () => {
      const antes = [], depois = [];
      document.querySelectorAll('[data-ltn]').forEach(inp => {
        const l = lista[+inp.dataset.ltn], nome = inp.value.trim();
        const cat = l._cat && Banco.pegar(l._cat)?.natureza === l.natureza ? l._cat : l.cat;
        delete l._cat;
        if (nome === (l.nome || '') && cat === l.cat) return;
        antes.push(U.copia(l));
        const d = {...l, cat};
        if (nome && nome !== l.desc) d.nome = nome; else delete d.nome;
        depois.push(d);
      });
      let regra = null;
      if (Dlg.v('lt-regra')) {
        const chave = R.norm($('lt-busca').value), nome = $('lt-nome').value.trim();
        if (chave.length < 3 || !nome) throw new Error('Para criar a regra: procure por pelo menos 3 letras e escreva o nome para os marcados');
        const n = id => { const v = U.lerValor($(id).value || ''); return isNaN(v) ? 0 : Math.abs(v); };
        const nat = depois[0]?.natureza || lista[0]?.natureza || 'despesa';
        regra = {id: U.novoId('g'), tipo: 'regra', chave, nome, cat: $('lt-cat').value, natureza: nat,
          diaDe: parseInt($('lt-d1').value) || 0, diaAte: parseInt($('lt-d2').value) || 0, valMin: n('lt-v1'), valMax: n('lt-v2')};
        for (const k of ['diaDe', 'diaAte', 'valMin', 'valMax']) if (!regra[k]) delete regra[k];
        if (Banco.de('regra').some(o => o.chave === chave && (o.natureza || 'despesa') === nat && mesmaCond(o, regra))) throw new Error('Já existe uma regra com esse texto e essas condições (edite em Ajustes → Nomes e regras)');
      }
      if (!depois.length && !regra) throw new Error('Nada mudou');
      await Banco.salvar([...depois, ...(regra ? [regra] : [])]);
      U.toast(`${depois.length} lançamentos renomeados${regra ? ' e regra criada' : ''}`, async () => { await Banco.salvar(antes); if (regra) await Banco.apagar([regra.id]); });
    }
  });
};
}
