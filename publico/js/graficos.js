// Gráficos simples, com a tabela sempre disponível embaixo.
import { h, dinheiro, nomeDoMes, tabela } from './ui.js';

const s = (tag, a, ...filhos) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(a)) el.setAttribute(k, v);
  el.append(...filhos);
  return el;
};
const curto = (centavos) => { const v = centavos / 100; return v >= 10000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }); };
const redondo = (max) => { const base = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].map((x) => x * base).find((x) => x >= max); };
const coluna = (x, y, l, a) => { const r = Math.min(4, a, l / 2); return `M${x} ${y + a}v${-(a - r)}q0 ${-r} ${r} ${-r}h${l - 2 * r}q${r} 0 ${r} ${r}v${a - r}z`; };

/** Colunas de entrada e saída por mês. */
export function entrouSaiu(meses) {
  const caixa = h('div.grafico');
  const dica = h('div.dica', { hidden: true });
  const max = Math.max(...meses.flatMap((m) => [m.entrou, m.saiu]));
  const teto = redondo(Math.max(max, 10000) / 4) * 4;
  const desenhar = (largura) => {
    const [alto, esq, baixo, topo] = [230, 58, 26, 10];
    const util = alto - baixo - topo;
    const y = (v) => topo + util - (v / teto) * util;
    const passo = (largura - esq) / meses.length;
    const grosso = Math.max(5, Math.min(24, passo / 3));
    const svg = s('svg', { viewBox: `0 0 ${largura} ${alto}`, role: 'group', 'aria-label': 'Quanto entrou e saiu em cada mês' });
    for (let i = 0; i <= 4; i++) {
      const v = (teto / 4) * i;
      svg.append(s('line', { x1: esq, x2: largura, y1: y(v), y2: y(v), class: i ? 'risco' : 'chao' }), s('text', { x: esq - 8, y: y(v) + 4, 'text-anchor': 'end' }, curto(v)));
    }
    meses.forEach((m, i) => {
      const meio = esq + passo * (i + 0.5);
      if (m.entrou) svg.append(s('path', { d: coluna(meio - grosso - 1, y(m.entrou), grosso, (m.entrou / teto) * util), class: 'b1' }));
      if (m.saiu) svg.append(s('path', { d: coluna(meio + 1, y(m.saiu), grosso, (m.saiu / teto) * util), class: 'b2' }));
      if (passo > 34 || i % 2 === 0) svg.append(s('text', { x: meio, y: alto - 6, 'text-anchor': 'middle' }, nomeDoMes(m.mes, true)));
      const alvo = s('rect', { x: esq + passo * i, y: topo, width: passo, height: util + baixo, class: 'alvo', tabindex: 0, role: 'img', 'aria-label': `${nomeDoMes(m.mes)}: entrou ${dinheiro(m.entrou)}, saiu ${dinheiro(m.saiu)}, sobrou ${dinheiro(m.sobrou)}` });
      const mostrar = () => {
        dica.replaceChildren(h('b', {}, nomeDoMes(m.mes)), h('span.sinal', {}, `Entrou ${dinheiro(m.entrou)}`), h('span.sinal.sai', {}, `Saiu ${dinheiro(m.saiu)}`), h('span', {}, `Sobrou ${dinheiro(m.sobrou)}`));
        dica.hidden = false;
        const metade = dica.offsetWidth / 2;
        dica.style.left = `${Math.min(Math.max(meio, metade), largura - metade)}px`;
        dica.style.top = `${Math.max(y(Math.max(m.entrou, m.saiu)) - 8, dica.offsetHeight - 30)}px`;
      };
      const esconder = () => { dica.hidden = true; };
      for (const e of ['pointerenter', 'focus']) alvo.addEventListener(e, mostrar);
      for (const e of ['pointerleave', 'blur']) alvo.addEventListener(e, esconder);
      svg.append(alvo);
    });
    caixa.replaceChildren(svg, dica);
  };
  new ResizeObserver(([e]) => { if (e.contentRect.width) desenhar(Math.round(e.contentRect.width)); }).observe(caixa);
  return [caixa, h('details', {}, h('summary', {}, 'Ver em tabela'), tabela(
    [['Mês', (m) => nomeDoMes(m.mes)], ['Entrou', (m) => dinheiro(m.entrou), 1], ['Saiu', (m) => dinheiro(m.saiu), 1], ['Sobrou', (m) => dinheiro(m.sobrou), 1]], meses))];
}
export const legenda = () => h('div.legenda', {}, h('span.sinal', {}, 'Entrou'), h('span.sinal.sai', {}, 'Saiu'));

/** itens: [{ nome, total, detalhe }] */
export function barras(itens, { sai = false } = {}) {
  const max = Math.max(...itens.map((i) => i.total), 1);
  return h(`ul.barras${sai ? '.sai' : ''}`, {}, itens.map((i) => h('li', {},
    h('div.nome', {}, h('span', {}, i.nome, i.detalhe && h('span.suave.menor', {}, `  ${i.detalhe}`)), h('b.num', {}, dinheiro(i.total))),
    h('div.trilho', {}, h('span', { largura: `${Math.max((i.total / max) * 100, 0.5)}%` })))));
}
