// Aba Ajustes: contas, cartões, categorias, o que se repete todo mês, dados (nuvem, Excel, JSON) e versão.
// Também a tela "Entrar", que aparece no modo nuvem para quem ainda não entrou.
{
const TIPOS_CONTA = {corrente: '🏛️ Conta corrente', poupanca: '🏦 Poupança', carteira: '👛 Dinheiro / carteira', outra: '💼 Outra'};

// ---------- Entrar (modo nuvem) ----------
Telas.entrar = {
  desenhar(main) {
    main.innerHTML = `<div class="caixa" style="max-width:440px;margin:30px auto;text-align:center">
      <div class="abrindo" style="padding:4px 0 0"><i>R$</i></div>
      <h2 style="margin:10px 0 4px">Minhas Finanças</h2>
      <p style="margin:0 0 6px;font-weight:600">🔒 Suas finanças são só suas</p>
      <p class="mut">${Banco.pronto ? 'Entre com o seu e-mail. Você recebe um link: abra o link <b>neste mesmo aparelho</b>.' : 'Conectando com a nuvem…'}</p>
      <form id="e-form" class="acoes" style="justify-content:center"${Banco.pronto ? '' : ' hidden'}>
        <input id="e-email" type="email" autocomplete="email" required placeholder="seu@email.com" aria-label="E-mail"
          style="height:44px;flex:1 1 220px;border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:0 12px">
        <button class="bt forte" style="height:44px">Enviar link</button>
      </form>
      <p class="erro" id="e-msg" role="status" style="margin-top:10px"></p></div>`;
    $('e-form').onsubmit = async e => {
      e.preventDefault();
      const msg = $('e-msg');
      msg.style.color = ''; msg.textContent = 'Enviando…';
      try { await Banco.entrar($('e-email').value.trim()); msg.style.color = 'var(--entra)'; msg.textContent = '✓ Link enviado! Abra o seu e-mail neste aparelho.'; }
      catch (er) { msg.textContent = 'Não deu: ' + er.message; }
    };
  }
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

// ---------- A aba ----------
Telas.ajustes = {
  desenhar(main) {
    const hoje = U.hoje();
    const recs = Banco.de('recorrente').sort((a, b) => (!!a.fim && a.fim < U.mesDe(hoje)) - (!!b.fim && b.fim < U.mesDe(hoje)) || a.dia - b.dia);
    const usoCat = new Map();
    for (const l of Calc.lancs()) if (l.cat) usoCat.set(l.cat, (usoCat.get(l.cat) || 0) + 1);
    const cats = nat => Calc.categorias(nat).map(c => `<button type="button" class="pill" data-cat="${c.id}" style="height:30px;font-size:14px;cursor:pointer;border:1px solid var(--line)">${c.icone || ''} ${esc(c.nome)}${usoCat.get(c.id) ? ` <span class="mut" style="font-weight:500">${usoCat.get(c.id)}</span>` : ''}</button>`).join(' ');
    const v = window.VERSAO;

    main.innerHTML = `
      <h2 class="tit">Ajustes</h2>
      <div class="grade">
        ${Perfis.secao()}
        <section class="caixa">
          <h3>Contas <button class="bt peq" id="a-conta">＋ Conta</button></h3>
          ${Calc.contas(true).map(c => `<div class="item" role="button" tabindex="0" data-conta="${c.id}" style="cursor:pointer"${c.arquivada ? ' title="Guardada"' : ''}>
            <div><div class="t" style="--cor:${Calc.corDe(c) || 'transparent'}${c.arquivada ? ';opacity:.5' : ''}"><span class="ponto"></span> ${esc(c.nome)}</div><div class="s">${TIPOS_CONTA[c.tipoConta] || ''}${c.arquivada ? ' · guardada' : ''}</div></div>
            <div class="v n">${U.dinheiro(Calc.saldoConta(c, hoje))}</div></div>`).join('') || '<p class="vazio">Nenhuma conta.</p>'}
        </section>
        <section class="caixa">
          <h3>Cartões de crédito <button class="bt peq" id="a-cartao">＋ Cartão</button></h3>
          ${Calc.cartoes(true).map(k => `<div class="item" role="button" tabindex="0" data-cartao="${k.id}" style="cursor:pointer">
            <div><div class="t" style="--cor:${Calc.corDe(k) || 'transparent'}${k.arquivado ? ';opacity:.5' : ''}"><span class="ponto"></span> 💳 ${esc(k.nome)}</div><div class="s">fecha dia ${k.fechamento} · vence dia ${k.vencimento}${k.arquivado ? ' · guardado' : ''}</div></div>
            <div class="v n">${k.limite ? U.dinheiro(k.limite) : ''}</div></div>`).join('') || '<p class="vazio">Nenhum cartão.</p>'}
        </section>
        <section class="caixa largo">
          <h3>Categorias <button class="bt peq" id="a-cat">＋ Categoria</button></h3>
          <p class="mut" style="margin:0 0 6px;font-size:13px">Despesas</p><div class="acoes" style="gap:6px">${cats('despesa')}</div>
          <p class="mut" style="margin:12px 0 6px;font-size:13px">Receitas</p><div class="acoes" style="gap:6px">${cats('receita')}</div>
        </section>
        ${Regras.secao()}
        <section class="caixa largo">
          <h3>Repetem todo mês <small>marque 🔁 num lançamento novo ou ao editar um</small></h3>
          <div class="acoes" style="gap:6px;margin-bottom:6px;font-size:14px">🔁 Criadas até <b>${U.nomeMes(Calc.horizonte())}</b>
            <button type="button" class="bt peq" id="a-rec-mais">＋ 12 meses (até ${U.nomeMes(U.somarMes(Calc.horizonte(), 12), 'ano')})</button>
            <span class="mut" style="font-size:12px">Os meses aparecem em Lançamentos como "a pagar" e "a receber". Para parar uma, toque nela e escolha o último mês.</span></div>
          ${recs.length ? recs.map(r => {
            const parou = r.fim && r.fim < U.mesDe(hoje);
            // Outra conta que se repete com o mesmo valor, perto do mesmo dia, no mesmo lugar: provavelmente repetida
            const gemea = !parou && recs.find(o => o !== r && !(o.fim && o.fim < U.mesDe(hoje)) && o.natureza === r.natureza && Math.abs(o.valor - r.valor) < .01
              && Math.abs(o.dia - r.dia) <= 3 && (r.cartao ? o.cartao === r.cartao : o.conta === r.conta));
            return `<div class="item" role="button" tabindex="0" data-rec="${r.id}" style="cursor:pointer${parou ? ';opacity:.5' : ''}">
              <div><div class="t">${Calc.cat(r.cat).icone || ''} ${esc(r.nome || r.desc)}</div><div class="s">${gemea ? `<span class="pill perto" title="Mesmo valor e mesmo dia que “${esc(gemea.nome || gemea.desc)}”: apague uma das duas">⚠ parece repetida</span> ` : ''}dia ${r.dia} · ${esc(Calc.onde(r))}${r.fim ? ` · ${parou ? 'parou em' : 'até'} ${U.nomeMes(r.fim, 'ano')}` : ''}</div></div>
              <div class="v n ${r.natureza === 'receita' ? 'entra' : ''}">${r.natureza === 'receita' ? '+' : ''}${U.dinheiro(r.valor)}</div></div>`;
          }).join('') : '<p class="vazio">Nada se repete ainda. Ao lançar o aluguel ou o salário, marque “Repete todo mês”.</p>'}
        </section>
        <section class="caixa largo">
          <h3>Dados</h3>
          <p style="margin:0 0 10px">${Banco.modo === 'nuvem'
            ? `☁️ Na nuvem, conectado como <b>${esc(Banco.usuario || '')}</b>. Os dados aparecem em todos os aparelhos em que você entrar.`
            : '💻 Guardado <b>só neste navegador</b>. Para usar no celular e no computador, configure a nuvem (veja o README) ou exporte e importe o JSON.'}</p>
          <div class="acoes">
            <button class="bt" id="a-extrato">🏦 Importar extratos e faturas (CSV, OFX ou PDF)</button>
            <button class="bt" id="a-xlsx">⬇️ Exportar para Excel</button>
            <button class="bt" id="a-json">⬇️ Cópia de segurança (JSON)</button>
            <label class="bt">📂 Importar Excel, planilha antiga ou JSON<input id="a-arq" type="file" accept=".xlsx,.xls,.json" hidden></label>
            ${Banco.modo === 'nuvem' ? '<button class="bt" id="a-atualizar">↻ Atualizar</button><button class="bt" id="a-sair">Sair</button>' : ''}
          </div>
          ${Pdfs.suportado ? `<div class="acoes" style="margin-top:10px;font-size:14px">📄 PDFs das faturas (só neste computador): <b>${Pdfs.nomePasta() ? 'pasta ' + esc(Pdfs.nomePasta()) : 'nenhuma pasta'}</b>
            <button class="bt peq" id="a-pdfs">${Pdfs.nomePasta() ? 'Trocar pasta' : '📁 Escolher pasta'}</button></div>` : ''}
          <p class="mut" style="font-size:13px;margin:10px 0 0">O Excel tem uma aba com todos os lançamentos. Dá para editar e importar de volta: a coluna “ID (não altere)” faz a importação atualizar em vez de duplicar; linhas sem ID viram lançamentos novos. O JSON guarda tudo (contas, cartões, metas…).</p>
        </section>
        <section class="caixa largo" data-sec="tema">
          <h3>🎨 Tema de cores</h3>
          <div class="seg" role="group" aria-label="Tema">
            ${[['oceano', '🌊 Oceano'], ['classico', '🌲 Clássico']].map(([k, n]) => `<button type="button" data-tema="${k}" aria-pressed="${(U.pref('tema') || 'oceano') === k}">${n}</button>`).join('')}
          </div>
          <p class="mut" style="font-size:13px;margin:8px 0 0">Oceano: azul, verde-água e verde. Clássico: o verde escuro de antes. Fica guardado neste aparelho.</p>
        </section>
        <section class="caixa largo">
          <h3>Versão ${esc(v.numero)} <small>${esc(v.data)}</small></h3>
          <ul style="margin:0;padding-left:18px;font-size:14px">${v.novidades.map(([n, t]) => `<li><b>${esc(n)}</b> – ${esc(t)}</li>`).join('')}</ul>
          <div class="acoes" style="margin-top:10px"><button class="bt peq" id="a-versao">Buscar versão nova</button></div>
        </section>
      </div>`;

    // Cada parte começa fechada: toque no título para abrir (o app lembra quais ficaram abertas)
    const abertas = new Set((U.pref('ajustes-abertos') || '').split(',').filter(Boolean));
    main.querySelectorAll('.grade > section.caixa').forEach((s, i) => {
      const h = s.querySelector('h3'); if (!h) return;
      const chave = s.dataset.sec || U.simples(h.firstChild?.textContent || String(i)).trim().split(' ')[0] || String(i);
      const corpo = document.createElement('div'); corpo.className = 'sec-corpo';
      while (h.nextSibling) corpo.appendChild(h.nextSibling);
      s.appendChild(corpo);
      s.classList.add('sec');
      const seta = document.createElement('span'); seta.className = 'sec-seta'; seta.setAttribute('aria-hidden', 'true'); h.prepend(seta);
      h.tabIndex = 0; h.setAttribute('role', 'button');
      const marcar = () => { const ab = abertas.has(chave); s.classList.toggle('fechada', !ab); h.setAttribute('aria-expanded', ab); };
      const trocar = e => { if (e.target.closest('button,a,label,input,select')) return; abertas.has(chave) ? abertas.delete(chave) : abertas.add(chave); U.pref('ajustes-abertos', [...abertas].join(',')); marcar(); };
      h.onclick = trocar; h.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trocar(e); } };
      marcar();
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
    $('a-arq').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) Importar.arquivo(f); };
    if ($('a-sair')) $('a-sair').onclick = () => Banco.sair().catch(e => U.toast('Erro: ' + e.message));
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
