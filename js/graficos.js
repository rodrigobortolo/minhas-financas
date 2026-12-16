// Gráficos feitos à mão, sem biblioteca: barras em HTML e um gráfico de colunas em SVG.
// Ao passar o mouse (ou tocar), qualquer elemento com data-dica mostra uma caixinha com o texto.
{
const G = window.Graficos = {
  // Barras deitadas, uma por categoria, todas da mesma cor (o tamanho é que importa).
  // dados: [{cat, valor}], já do maior para o menor. Mostra até 8 e junta o resto em "Outras".
  categorias(dados) {
    if (!dados.length) return '<p class="vazio">Nenhum gasto neste mês.</p>';
    const total = dados.reduce((t, x) => t + x.valor, 0);
    let lista = dados;
    if (dados.length > 8) {
      const resto = dados.slice(7).reduce((t, x) => t + x.valor, 0);
      lista = [...dados.slice(0, 7), {cat: '*outras', valor: resto, n: dados.length - 7}];
    }
    const maior = lista.reduce((m, x) => Math.max(m, x.valor), 0);
    return lista.map(x => {
      const c = x.cat === '*outras' ? {icone: '⋯', nome: `Outras (${x.n})`} : Calc.cat(x.cat);
      const pct = Math.round(x.valor / total * 100);
      return `<div class="gbar" role="button" tabindex="0" data-cat="${esc(x.cat)}" data-dica="${esc(esc(c.nome))}: ${U.dinheiro(x.valor)} (${pct}% dos gastos)">
        <span class="nome">${c.icone || ''} ${esc(c.nome)}</span>
        <span class="trilho"><i style="width:${(x.valor / maior * 100).toFixed(1)}%"></i></span>
        <span class="val n">${U.dinheiro(x.valor)}<small>${pct}%</small></span></div>`;
    }).join('');
  },

  // Colunas lado a lado: entradas (azul) e saídas (laranja) dos últimos meses
  // opcoes.so = nome da série quando é uma só (ex.: 'Proventos'); x.rotulo/x.titulo trocam o nome do mês (ex.: o ano)
  meses(lista, opcoes = {}) {
    // largo: caixa da largura toda (desenho mais comprido para as letras não ficarem enormes)
    const L = opcoes.largo ? 900 : 460, A = opcoes.largo ? 240 : 210, esq = 50, base = A - 26, topo = 10;
    const maior = Math.max(1, ...lista.flatMap(x => [x.entra, x.sai]));
    const passo = escala(maior);
    const max = Math.ceil(maior / passo) * passo;
    const y = v => base - (v / max) * (base - topo);
    const larg = (L - esq) / lista.length, col = Math.min(26, larg * (opcoes.so ? .5 : .3));
    let s = `<svg class="meses" viewBox="0 0 ${L} ${A}" role="img" aria-label="Entradas e saídas dos últimos ${lista.length} meses">`;
    for (let v = 0; v <= max; v += passo) {
      s += `<line class="grid" x1="${esq}" x2="${L}" y1="${y(v)}" y2="${y(v)}"/><text x="${esq - 8}" y="${y(v) + 4}" text-anchor="end">${curto(v)}</text>`;
    }
    lista.forEach((x, i) => {
      const cx = esq + larg * i + larg / 2;
      const coluna = (v, cls, dx) => v > 0 ? `<path class="${cls}" d="${caminho(cx + dx, y(v), col, base - y(v))}"/>` : '';
      s += opcoes.so ? coluna(x.entra, 'entra', -col / 2) : coluna(x.entra, 'entra', -col - 1) + coluna(x.sai, 'sai', 1);
      // Muitos meses: o nome aparece um sim, um não
      const mostra = lista.length <= 14 || i % Math.ceil(lista.length / 12) === 0;
      if (mostra) s += `<text x="${cx}" y="${A - 6}" text-anchor="middle">${x.rotulo || U.nomeMes(x.mes, 'ano')}</text>`;
      const tit = x.titulo || U.nomeMes(x.mes);
      s += `<rect class="alvo" x="${esq + larg * i}" y="${topo}" width="${larg}" height="${base - topo}" data-mes="${x.mes}"
        data-dica="<b>${tit}</b><br>${opcoes.so ? `${opcoes.so}: ${U.dinheiro(x.entra)}` : `Entradas: ${U.dinheiro(x.entra)}<br>Saídas: ${U.dinheiro(x.sai)}<br>Sobra: ${U.dinheiro(x.entra - x.sai)}`}"/>`;
    });
    return `<div class="legenda">${opcoes.so ? `<span style="--c:var(--s1)">${opcoes.so}</span>` : '<span style="--c:var(--s1)">Entradas</span><span style="--c:var(--s2)">Saídas</span>'}</div>${s}</svg>`;
  }
};

// Coluna com as pontas de cima arredondadas (4px) e a base reta
function caminho(x, y, w, h) {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
// Um passo "bonito" para as linhas de grade (1, 2 ou 5 vezes uma potência de 10)
function escala(max) {
  const bruto = max / 4, p = 10 ** Math.floor(Math.log10(bruto));
  return [1, 2, 5, 10].map(m => m * p).find(v => v >= bruto);
}
const curto = v => v >= 1000 ? (v / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + ' mil' : String(v);

// Caixinha que segue o mouse
const dica = $('dica');
document.addEventListener('pointermove', e => {
  const alvo = e.target.closest?.('[data-dica]');
  if (!alvo) { dica.hidden = true; return; }
  dica.innerHTML = alvo.dataset.dica;
  dica.hidden = false;
  const r = dica.getBoundingClientRect();
  dica.style.left = Math.min(innerWidth - r.width - 8, e.clientX + 14) + 'px';
  dica.style.top = (e.clientY + 18 + r.height > innerHeight ? e.clientY - r.height - 10 : e.clientY + 18) + 'px';
});
document.addEventListener('scroll', () => dica.hidden = true, true);
}
