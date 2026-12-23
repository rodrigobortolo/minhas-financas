// "Tenho um valor para investir": calculadora de aporte da Carteira na B3 (aba Metas).
//
// Quem decide é o usuário: ele escreve quanto quer ter em cada classe (as metas) e escolhe os ativos e as cotas.
// O app só faz as contas: quanto falta para cada meta, quantas cotas cabem no dinheiro e como a carteira ficaria.
// Nada é comprado. Só as metas são gravadas: {tipo: 'b3meta', id: 'b3meta-<perfil>', classes: {'FIIs': 70, …}}
{
const A = window.Aporte = {};
const CLASSES = ['Ações', 'FIIs', 'BDR', 'ETF', 'Renda fixa', 'Tesouro Direto'];
const ICONE = {'Ações': '📈', 'FIIs': '🏢', 'BDR': '🌎', 'ETF': '🧺', 'Renda fixa': '🏦', 'Tesouro Direto': '🇧🇷'};
const EM_REAIS = ['Renda fixa', 'Tesouro Direto'];      // sem cotas inteiras: digita o valor

// ---------- As contas ----------
// Quanto do aporte vai para cada classe, sem vender nada.
// Falta da classe = meta × (carteira + aporte) − o que já tem. Quem passou da meta não recebe;
// se o dinheiro não cobre tudo o que falta, divide na proporção do que falta em cada uma.
// valores e metas: {classe: número}; as metas precisam somar 100. Devolve {classe: valor}
A.dividirMetas = (valores, metas, aporte) => {
  const total = CLASSES.reduce((t, c) => t + (valores[c] || 0), 0) + aporte;
  const falta = {}; let soma = 0;
  for (const c of CLASSES) soma += falta[c] = Math.max(0, (metas[c] || 0) / 100 * total - (valores[c] || 0));
  const r = {}; let resto = Math.round(aporte * 100);
  for (const c of CLASSES) { r[c] = soma > 0 ? Math.floor(aporte * 100 * falta[c] / soma + 1e-6) : 0; resto -= r[c]; }
  // Os centavos que sobram do arredondamento vão para a classe em que mais falta
  const maior = CLASSES.slice().sort((a, b) => falta[b] - falta[a])[0];
  if (soma > 0) r[maior] += resto;
  for (const c of CLASSES) r[c] /= 100;
  return r;
};
// Divide o dinheiro em partes iguais entre os ativos marcados, em cotas inteiras.
// O troco compra mais uma cota do que recebeu menos, enquanto couber. precos: [número]; devolve [cotas]
A.dividirIgual = (precos, dinheiro) => {
  const parte = dinheiro / precos.length, cotas = precos.map(p => Math.floor(parte / p + 1e-9));
  let sobra = dinheiro - cotas.reduce((t, q, i) => t + q * precos[i], 0);
  for (;;) {
    const i = precos.map((p, i) => i).filter(i => precos[i] <= sobra + 1e-6).sort((a, b) => cotas[a] * precos[a] - cotas[b] * precos[b])[0];
    if (i === undefined) return cotas;
    cotas[i]++; sobra -= precos[i];
  }
};

// ---------- A janela ----------
const idMeta = () => 'b3meta-' + Banco.perfil;
// "10.000" aqui é dez mil (o U.lerValor sozinho leria 10)
const num = v => { let t = String(v ?? '').replace('%', '').trim(); if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); const n = U.lerValor(t); return isNaN(n) || n < 0 ? 0 : n; };
const pct = v => v.toLocaleString('pt-BR', {maximumFractionDigits: 1}) + '%';
// O que foi digitado fica até recarregar a página, mesmo fechando a janela (um rascunho por perfil)
const rascunhos = {};

A.abrir = function () {
  const c = Carteira.calcular();
  if (!c.temPos) return U.toast('Importe antes a Posição da B3: a conta usa o preço de cada ativo');
  const ativos = c.lista.filter(a => a.ativo);
  const valores = {}; for (const cl of CLASSES) valores[cl] = U.cent(ativos.filter(a => a.classe === cl).reduce((t, a) => t + (a.valor || 0), 0));
  const total = U.cent(CLASSES.reduce((t, cl) => t + valores[cl], 0));
  const r = rascunhos[Banco.perfil] ||= {valor: '', metas: {...(Banco.pegar(idMeta())?.classes || {})}, qtd: {}, preco: {}, marcado: {}, reais: {}, novos: []};
  const provMes = ativos.filter(a => !EM_REAIS.includes(a.classe)).reduce((t, a) => t + (a.provCota12 || 0) * a.qtd, 0) / 12;

  // Linhas de cada classe: os ativos que já tem e os que ele acrescentou
  const linhas = cl => [...ativos.filter(a => a.classe === cl && a.preco > 0).sort((a, b) => a.cod.localeCompare(b.cod)).map(a => ({k: a.chave, cod: a.cod, a, base: a.preco})),
    ...r.novos.filter(n => n.classe === cl).map(n => ({k: n.k, cod: n.cod, base: n.preco, novo: true}))];
  const preco = l => r.preco[l.k] !== undefined ? num(r.preco[l.k]) : l.base;
  const cotas = l => Math.floor(num(r.qtd[l.k]));
  const usadoEm = cl => U.cent(EM_REAIS.includes(cl) ? num(r.reais[cl]) : linhas(cl).reduce((t, l) => t + cotas(l) * preco(l), 0));
  const usado = () => U.cent(CLASSES.reduce((t, cl) => t + usadoEm(cl), 0));
  const somaMetas = () => Math.round(CLASSES.reduce((t, cl) => t + num(r.metas[cl]), 0) * 10) / 10;
  const sugestao = () => somaMetas() === 100 && num(r.valor) > 0 ? A.dividirMetas(valores, Object.fromEntries(CLASSES.map(cl => [cl, num(r.metas[cl])])), num(r.valor)) : null;
  const idC = cl => CLASSES.indexOf(cl);

  const htmlLinha = l => `<div class="ap-lin" data-k="${esc(l.k)}">
      <label class="check"><input type="checkbox" data-ap-marca="${esc(l.k)}"${r.marcado[l.k] ? ' checked' : ''}><span>${esc(l.cod)}</span></label>
      <label>Cotas<input class="n" data-ap-qtd="${esc(l.k)}" inputmode="numeric" autocomplete="off" placeholder="0" value="${esc(r.qtd[l.k] || '')}"></label>
      <label>Preço<input class="n" data-ap-preco="${esc(l.k)}" inputmode="decimal" autocomplete="off" value="${esc(r.preco[l.k] ?? U.numero(l.base))}"></label>
      <div class="ap-res n" data-ap-res="${esc(l.k)}"></div>
      ${l.novo ? `<button type="button" class="bt peq" data-ap-tirar="${esc(l.k)}" aria-label="Tirar ${esc(l.cod)}">✕</button>` : ''}</div>`;
  const htmlClasses = () => CLASSES.filter(cl => valores[cl] > 0 || num(r.metas[cl]) > 0 || r.novos.some(n => n.classe === cl)).map(cl => `<details class="ap-cl" data-cl-ap="${idC(cl)}"${abertas.has(cl) ? ' open' : ''}>
      <summary><b>${ICONE[cl]} ${cl}</b><span data-ap-uso="${idC(cl)}"></span></summary>
      ${EM_REAIS.includes(cl) ? `<label class="ap-reais">Quanto vai colocar (R$)<input class="n" data-ap-reais="${idC(cl)}" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(r.reais[cl] || '')}"></label>`
        : `${linhas(cl).map(htmlLinha).join('') || '<p class="mut" style="margin:8px 0;font-size:13px">Você ainda não tem nada desta classe. Acrescente um ativo abaixo.</p>'}
          <div class="acoes" style="margin-top:8px"><button type="button" class="bt peq" data-ap-igual="${idC(cl)}">Dividir entre os marcados</button><span class="mut" style="font-size:12px" data-ap-aviso="${idC(cl)}" role="status"></span></div>`}
    </details>`).join('');
  const abertas = new Set(CLASSES.filter(cl => usadoEm(cl) > 0));

  Dlg.abrir({
    titulo: '💰 Tenho um valor para investir',
    largo: true,
    corpo: `<div class="ap">
      <p class="mut" style="margin:0 0 10px;font-size:13px">Você escolhe as metas e os ativos; o app faz as contas. Nada é comprado, e nenhum ativo é recomendado.</p>
      <label class="ap-valor">1. Quanto tenho para investir (R$)<input id="ap-valor" class="n" inputmode="decimal" autocomplete="off" placeholder="Ex.: 10.000,00" value="${esc(r.valor)}" autofocus></label>
      <h3 class="ap-h">2. Quanto quero ter em cada classe</h3>
      <div class="rolar"><table class="tabela ap-tab"><thead><tr><th>Classe</th><th>Hoje</th><th>Meta</th><th>Colocar</th><th>Ficaria</th></tr></thead><tbody>
        ${CLASSES.map(cl => `<tr><td>${ICONE[cl]} ${cl}</td><td class="n">${pct(total ? valores[cl] / total * 100 : 0)}<br class="so-pc"><small class="mut so-pc">${U.dinheiro(valores[cl])}</small></td>
          <td><span class="ap-pct"><input class="n" data-ap-meta="${idC(cl)}" aria-label="Meta de ${cl} em %" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(r.metas[cl] ?? '')}">%</span></td>
          <td class="n" data-ap-sug="${idC(cl)}"></td><td class="n" data-ap-dep="${idC(cl)}"></td></tr>`).join('')}</tbody></table></div>
      <div class="acoes" style="margin-top:8px"><button type="button" class="bt peq" id="ap-guardar">Guardar metas</button><button type="button" class="bt peq" id="ap-atual">Preencher como está hoje</button>
        <span id="ap-soma" role="status" style="font-size:13px"></span></div>
      <h3 class="ap-h">3. Em que ativos colocar</h3>
      <p class="mut" style="margin:0 0 6px;font-size:13px">Digite as cotas. Ou marque os ativos que você escolheu e toque em Dividir: o valor da classe é repartido em partes iguais.</p>
      <div id="ap-classes"></div>
      <details class="ap-cl"><summary><b>＋ Outro ativo</b><span class="mut">que ainda não tenho</span></summary>
        <div class="ap-novo"><label>Código<input id="ap-n-cod" autocomplete="off" autocapitalize="characters" placeholder="Ex.: ABCD11"></label>
          <label>Classe<select id="ap-n-cl">${CLASSES.filter(cl => !EM_REAIS.includes(cl)).map(cl => `<option${cl === 'FIIs' ? ' selected' : ''}>${cl}</option>`).join('')}</select></label>
          <label>Preço<input id="ap-n-preco" class="n" inputmode="decimal" autocomplete="off" placeholder="0,00"></label>
          <button type="button" class="bt peq" id="ap-n-ok">Acrescentar</button></div><p class="erro" id="ap-n-erro" role="alert"></p></details>
      <div class="ap-fim" id="ap-fim" aria-live="polite"></div>
      <div class="acoes" style="margin-top:8px"><button type="button" class="bt peq" id="ap-limpar">Limpar as cotas</button></div>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Preços da posição de ${U.dataBR(c.posData)}; dá para mudar cada um. Sem imposto nem taxas. Proventos por mês: média dos últimos 12 meses, sem renda fixa e sem ativos novos; podem mudar.</p></div>`,
    aoAbrir(corpo) {
      const q = (nome, v) => corpo.querySelector(`[data-ap-${nome}="${CSS.escape(String(v))}"]`);
      const contas = () => {
        const valor = num(r.valor), soma = somaMetas(), sug = sugestao(), gasto = usado(), sobra = U.cent(valor - gasto), depois = total + gasto;
        $('ap-soma').innerHTML = soma === 100 ? '<span class="entra">✓ As metas somam 100%</span>' : soma === 0 ? '<span class="mut">As metas precisam somar 100%</span>'
          : `<span class="sai">Somam ${pct(soma)}: ${soma < 100 ? 'faltam ' + pct(100 - soma) : 'passaram ' + pct(soma - 100)}</span>`;
        for (const cl of CLASSES) {
          const i = idC(cl), u = usadoEm(cl);
          q('sug', i).innerHTML = sug ? (sug[cl] > 0 ? `<b>${U.dinheiro(sug[cl])}</b>` : `<span class="mut">${num(r.metas[cl]) || valores[cl] ? 'já passou' : '—'}</span>`) : '<span class="mut">—</span>';
          q('dep', i).innerHTML = `${pct(depois ? (valores[cl] + u) / depois * 100 : 0)}${u ? `<br><small class="entra">+${U.dinheiro(u)}</small>` : ''}`;
          const e = q('uso', i); if (e) e.innerHTML = sug?.[cl] > 0 ? `${U.dinheiro(u)} de ${U.dinheiro(sug[cl])}` : u ? U.dinheiro(u) : '';
          if (!EM_REAIS.includes(cl)) for (const l of linhas(cl)) {
            const n = cotas(l), p = preco(l), g = U.cent(n * p), el = q('res', l.k); if (!el) continue;
            el.innerHTML = !n ? '' : `<b>${U.dinheiro(g)}</b><small class="mut">${l.a?.pagou != null ? `médio ${U.numero(l.a.precoMedio)} → ${U.numero((l.a.pagou + g) / (l.a.qtd + n))}` : l.novo ? 'ativo novo' : ''}</small>`;
          }
        }
        const provDepois = provMes + CLASSES.flatMap(linhas).reduce((t, l) => t + (l.a?.provCota12 || 0) * cotas(l), 0) / 12;
        $('ap-fim').innerHTML = `<div><small>Usei</small><b class="n">${U.dinheiro(gasto)}</b></div>
          <div><small>${sobra < 0 ? 'Passou' : 'Sobra'}</small><b class="n ${sobra < 0 ? 'sai' : ''}">${U.dinheiro(Math.abs(sobra))}</b></div>
          <div><small>Proventos por mês</small><b class="n">${U.dinheiro(provMes)}${provDepois > provMes + .004 ? ` → <span class="entra">${U.dinheiro(provDepois)}</span>` : ''}</b></div>`;
      };
      const montar = () => {
        $('ap-classes').innerHTML = htmlClasses();
        corpo.querySelectorAll('[data-cl-ap]').forEach(d => d.ontoggle = () => abertas[d.open ? 'add' : 'delete'](CLASSES[d.dataset.clAp]));
        contas();
      };
      corpo.oninput = e => {
        const d = e.target.dataset, v = e.target.value;
        if (e.target.id === 'ap-valor') r.valor = v;
        else if (d.apMeta !== undefined) r.metas[CLASSES[d.apMeta]] = v;
        else if (d.apQtd !== undefined) r.qtd[d.apQtd] = v;
        else if (d.apPreco !== undefined) r.preco[d.apPreco] = v;
        else if (d.apReais !== undefined) r.reais[CLASSES[d.apReais]] = v;
        else if (d.apMarca !== undefined) { r.marcado[d.apMarca] = e.target.checked; return; }
        else return;
        // Uma meta nova pode fazer aparecer uma classe que ele ainda não tem
        if (d.apMeta !== undefined) montar(); else contas();
      };
      corpo.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.apTirar !== undefined) { const k = b.dataset.apTirar; r.novos = r.novos.filter(n => n.k !== k); for (const o of [r.qtd, r.preco, r.marcado]) delete o[k]; montar(); }
        if (b.dataset.apIgual !== undefined) {
          const cl = CLASSES[b.dataset.apIgual], diz = t => q('aviso', b.dataset.apIgual).textContent = t;
          const ls = linhas(cl).filter(l => r.marcado[l.k] && preco(l) > 0);
          if (!(num(r.valor) > 0)) return diz('Digite antes quanto tem para investir.');
          if (!ls.length) return diz('Marque pelo menos um ativo.');
          // O dinheiro: a parte da classe (ou tudo, sem metas), menos o que já foi para os não marcados, sem passar do que sobra
          const dosMarcados = ls.reduce((t, l) => t + cotas(l) * preco(l), 0), sug = sugestao();
          const livre = num(r.valor) - usado() + dosMarcados;
          const dinheiro = Math.min(livre, sug ? sug[cl] - (usadoEm(cl) - dosMarcados) : livre);
          if (ls.every(l => preco(l) > dinheiro)) return diz(sug && !sug[cl] ? 'Esta classe já passou da meta: digite as cotas se quiser mesmo assim.' : 'O valor não dá para uma cota.');
          A.dividirIgual(ls.map(preco), dinheiro).forEach((n, i) => r.qtd[ls[i].k] = n ? String(n) : '');
          montar();
        }
      };
      $('ap-atual').onclick = () => {
        // Porcentagens de hoje sem casas quebradas; a diferença do arredondamento vai para a maior
        const p = CLASSES.map(cl => total ? Math.round(valores[cl] / total * 100) : 0), m = CLASSES.map((_, i) => i).sort((a, b) => valores[CLASSES[b]] - valores[CLASSES[a]])[0];
        p[m] += 100 - p.reduce((a, b) => a + b, 0);
        CLASSES.forEach((cl, i) => { r.metas[cl] = p[i] ? String(p[i]) : ''; q('meta', i).value = r.metas[cl]; });
        montar();
      };
      $('ap-guardar').onclick = async () => {
        if (somaMetas() !== 100) return contas();
        try {
          await Banco.salvar({id: idMeta(), tipo: 'b3meta', classes: Object.fromEntries(CLASSES.filter(cl => num(r.metas[cl]) > 0).map(cl => [cl, num(r.metas[cl]).toLocaleString('pt-BR', {useGrouping: false})]))});
          $('ap-soma').innerHTML = '<span class="entra">✓ Metas guardadas</span>';
        } catch (e) { $('ap-soma').innerHTML = `<span class="sai">Não consegui guardar: ${esc(e.message)}</span>`; }
      };
      $('ap-limpar').onclick = () => { r.qtd = {}; r.reais = {}; montar(); };
      $('ap-n-ok').onclick = () => {
        const cod = $('ap-n-cod').value.trim().toUpperCase(), cl = $('ap-n-cl').value, p = num($('ap-n-preco').value), erro = t => $('ap-n-erro').textContent = t;
        if (!/^[A-Z0-9]{4,8}$/.test(cod)) return erro('Confira o código (ex.: ABCD11).');
        if (!p) return erro('Digite o preço de uma cota.');
        if (ativos.some(a => a.cod === cod) || r.novos.some(n => n.cod === cod)) return erro('Este ativo já está na lista.');
        erro(''); r.novos.push({k: 'novo-' + cod, cod, classe: cl, preco: p}); abertas.add(cl);
        $('ap-n-cod').value = $('ap-n-preco').value = '';
        montar();
      };
      montar();
    }
  });
};
}
