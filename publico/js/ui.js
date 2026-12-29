// Peças usadas em todas as telas.
import { lerCentavos, lerNumero, paraCampo, dinheiro } from './numeros.js';

/** Cria um elemento. Texto sempre entra como texto, nunca como HTML. */
export function h(tag, props = {}, ...filhos) {
  const [nome, ...classes] = tag.split('.');
  const el = document.createElement(nome || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'classe') el.className += ` ${v}`;
    else if (k === 'largura') el.style.width = v;
    else if (k in el && !['list', 'form', 'role'].includes(k) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...filhos.flat(3).filter((f) => f !== null && f !== undefined && f !== false));
  return el;
}

const DESENHOS = {
  painel: 'M3 12 12 4l9 8M6 10v10h12V10', balanca: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z', dinheiro: 'M3 7h18v11H3zM12 15a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M6 10v5M18 10v5',
  pessoas: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6M18 14.500c2 .8 3.500 2.600 3.500 5.500', cubo: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  contato: 'M5 3h14v18H5zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M8 17c.5-2 2-3 4-3s3.500 1 4 3M2.500 8H5M2.500 12H5M2.500 16H5', agenda: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4', caderno: 'M6 3h13v18H6zM6 3v18M10 8h5M10 12h5M3.500 7H6M3.500 12H6M3.500 17H6',
  grafico: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6', conversa: 'M4 5h16v11H10l-5 4v-4H4zM8.500 10.500h.01M12 10.500h.01M15.500 10.500h.01', ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5',
  mais: 'M12 5v14M5 12h14', fechar: 'M6 6l12 12M18 6L6 18', certo: 'M5 12.500l4.500 4.500L19 7.500', seta: 'M5 12h14M13 6l6 6-6 6', volta: 'M19 12H5M11 6l-6 6 6 6', entra: 'M12 4v13M6 11l6 6 6-6M5 21h14', sai: 'M12 20V7M6 13l6-6 6 6M5 3h14',
  lapis: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', sino: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', imprimir: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z', zap: 'M4 20l1.200-4A8 8 0 1 1 8.500 19zM9 9c0 3.500 2.500 6 6 6', baixar: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  microfone: 'M12 14.500a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6', parar: 'M7.500 7.500h9v9h-9z', camera: 'M4 8h3.500L9 5.500h6L16.500 8H20v11H4zM12 16.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400', som: 'M4 10v4h3.500L12 18V6L7.500 10zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11',
  fixar: 'M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7', escreve: 'M4 6h16M4 11h16M4 16h9', menu: 'M4 7h16M4 12h16M4 17h16', pessoa: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.500 21c0-4.500 3.500-7 7.500-7s7.500 2.500 7.500 7',
};
export function icone(nome) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icone'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d', DESENHOS[nome]); svg.append(p);
  return svg;
}

// ---------- Datas ----------
const dois = (n) => String(n).padStart(2, '0');
export const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`; };
export const somarDias = (data, n) => { const [a, m, d] = data.split('-').map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${dois(x.getMonth() + 1)}-${dois(x.getDate())}`; };
export const somarMeses = (mes, n) => { const [a, m] = mes.split('-').map(Number); const x = new Date(a, m - 1 + n, 1); return `${x.getFullYear()}-${dois(x.getMonth() + 1)}`; };
export const fimDoMes = (mes) => somarDias(`${somarMeses(mes, 1)}-01`, -1);
export const comoData = (data) => { const [a, m, d] = data.split('-').map(Number); return new Date(a, m - 1, d); };
export const dataBr = (data) => (data ? data.slice(0, 10).split('-').reverse().join('/') : '');
export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const nomeDoMes = (mes, curto = false) => comoData(`${mes}-01`).toLocaleDateString('pt-BR', { month: curto ? 'short' : 'long', ...(curto ? {} : { year: 'numeric' }) }).replace('.', '');
/** "Hoje", "Amanhã", "sexta, 01/01" ou "Venceu há 3 dias" */
export function quando(data, { venceu = false } = {}) {
  const dias = Math.round((comoData(data) - comoData(hoje())) / 864e5);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Amanhã';
  if (dias === -1) return venceu ? 'Venceu ontem' : 'Ontem';
  if (dias < 0) return venceu ? (dias > -60 ? `Venceu há ${-dias} dias` : `Venceu em ${dataBr(data)}`) : dataBr(data);
  return dias < 7 ? `${DIAS[comoData(data).getDay()]}, ${dataBr(data).slice(0, 5)}` : dataBr(data);
}
export const etiquetaData = (data) => h(`span.etiqueta${data < hoje() ? '.atraso' : data === hoje() ? '.hoje' : ''}`, {}, quando(data, { venceu: true }));

// ---------- Recados e janelas ----------
let recados;
/** fica: não some sozinho. Quem chamou tira com a função devolvida. */
export function recado(texto, { erro = false, acao, aoClicar, fica = false } = {}) {
  recados ??= h('div.recados', { popover: 'manual', role: 'status', 'aria-live': 'polite' });
  // Vai para dentro da janela aberta, senão ficaria atrás dela.
  const dono = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
  if (recados.parentNode !== dono) dono.append(recados);
  const el = h(`div.recado${erro ? '.erro' : ''}`, {}, texto, acao && h('button.limpo', { type: 'button', onclick: () => { el.remove(); aoClicar(); } }, acao));
  recados.append(el);
  try { recados.hidePopover(); } catch { /* ainda não estava aberto */ }
  try { recados.showPopover(); } catch { /* navegador antigo: aparece mesmo assim */ }
  if (!fica) setTimeout(() => el.remove(), erro || acao ? 7000 : 3500);
  return () => el.remove();
}

/** Abre uma janela. conteudo recebe a função fechar. */
export function janela(titulo, conteudo, { larga = false, aoFechar } = {}) {
  const d = h(`dialog${larga ? '.larga' : ''}`, { 'aria-label': titulo });
  const fechar = () => d.close();
  d.addEventListener('close', () => { if (recados && d.contains(recados)) document.body.append(recados); d.remove(); aoFechar?.(); });
  const topo = h('header', {}, h('h2', {}, titulo), h('button.redondo', { type: 'button', 'aria-label': 'Fechar', onclick: fechar }, icone('fechar')));
  const { corpo, rodape, enviar } = conteudo(fechar);
  const partes = [topo, h('div.dentro', {}, corpo), rodape && h('footer', {}, rodape)];
  if (enviar) {
    const form = h('form', { novalidate: true }, partes);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const botao = e.submitter ?? form.querySelector('button[type=submit]');
      if (botao?.disabled) return;
      if (botao) botao.disabled = true;
      try { if ((await enviar(form)) !== false) fechar(); } catch (erro) { recado(erro.message, { erro: true }); } finally { if (botao) botao.disabled = false; }
    });
    d.append(form);
  } else d.append(h('div.janela', {}, partes));
  document.body.append(d);
  d.showModal();
  (d.querySelector('.falta') ?? d.querySelector('[autofocus]') ?? d.querySelector('.dentro input:not([type=date]), .dentro select, .dentro textarea') ?? d.querySelector('footer .cheio'))?.focus();
  return { fechar, d };
}

export const botaoSalvar = (texto = 'Salvar', classe = 'cheio') => h(`button.botao.${classe}`, { type: 'submit' }, texto);
export const botaoVoltar = (fechar, texto = 'Cancelar') => h('button.botao', { type: 'button', onclick: fechar }, texto);

export const confirmar = (titulo, texto, botao = 'Excluir') =>
  new Promise((ok) => {
    let sim = false;
    janela(titulo, (fechar) => ({ corpo: h('p', {}, texto), rodape: [botaoVoltar(fechar), h('button.botao.perigo', { type: 'button', onclick: () => { sim = true; fechar(); } }, botao)] }), { aoFechar: () => ok(sim) });
  });

// ---------- Campos ----------
let serie = 0;
/** tipo: texto, dinheiro, preco, numero, data, hora, senha, lista, area */
export function campo(rotulo, nome, { tipo = 'texto', valor, opcoes, ajuda, classe = '', falta = false, extra, ...resto } = {}) {
  const id = `c${++serie}`;
  let el;
  const props = { id, name: nome, ...resto };
  if (tipo === 'lista') {
    el = h('select', props, opcoes.map(([v, t]) => h('option', { value: String(v), selected: String(v) === String(valor ?? '') }, t)));
  } else if (tipo === 'area') {
    el = h('textarea', props); el.value = valor ?? '';
  } else {
    const nativo = { data: 'date', hora: 'time', senha: 'password' }[tipo] ?? 'text';
    el = h('input.entrada', { type: nativo, inputmode: ['dinheiro', 'preco', 'numero'].includes(tipo) ? 'decimal' : null, autocomplete: tipo === 'senha' ? null : 'off', ...props });
    el.value = ['dinheiro', 'preco'].includes(tipo) ? paraCampo(valor) : tipo === 'numero' && typeof valor === 'number' ? String(valor).replace('.', ',') : valor ?? '';
  }
  el.dataset.tipo = tipo;
  if (falta) el.classList.add('falta');
  el.addEventListener('input', () => el.classList.remove('falta'));
  const caixa = ['dinheiro', 'preco'].includes(tipo) ? h('div.com-cifrao', {}, el) : el;
  return h('div.campo', { classe }, h('label', { for: id }, rotulo), extra ? h('div.com-botao', {}, caixa, extra) : caixa, ajuda && h('span.ajuda', {}, ajuda));
}
export const marcar = (rotulo, nome, { valor = false, classe = '', ...resto } = {}) =>
  h('label.marcar', { classe }, h('input', { type: 'checkbox', name: nome, checked: !!valor, ...resto }), h('span', {}, rotulo));

/** Botões lado a lado em que só um fica marcado. */
export function escolha(nome, opcoes, valor, { sai = false, aoMudar, rotulo } = {}) {
  const guardado = h('input', { type: 'hidden', name: nome }); guardado.value = valor;
  const el = h(`div.escolha${sai ? '.sai' : ''}`, { role: 'group', 'aria-label': rotulo ?? nome }, guardado, opcoes.map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === valor), onclick: (e) => {
      guardado.value = v;
      for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      aoMudar?.(v);
    } }, t)));
  return el;
}

/** Lê o formulário já convertido. Marca de vermelho o que não dá para entender. */
export function lerForm(form) {
  const dados = {};
  let ruim = null;
  for (const el of form.querySelectorAll('[name]')) {
    if (el.closest('[hidden]')) continue;
    if (el.type === 'checkbox') { dados[el.name] = el.checked; continue; }
    const tipo = el.dataset.tipo;
    const texto = el.value.trim();
    if (['dinheiro', 'preco', 'numero'].includes(tipo)) {
      const v = tipo === 'dinheiro' ? lerCentavos(texto) : lerNumero(texto);
      if (texto && v === null) { el.classList.add('falta'); ruim ??= el; }
      dados[el.name] = tipo === 'preco' && v !== null ? Math.round(v * 10000) / 100 : v;
    } else dados[el.name] = texto || null;
  }
  if (ruim) { ruim.focus(); throw new Error('Tem um número que não consegui entender. Escreva assim: 1.250,50'); }
  return dados;
}

// ---------- Pedaços prontos ----------
export const FORMAS = [['', 'Não informar'], ['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['cartao', 'Cartão'], ['boleto', 'Boleto'], ['transferencia', 'Transferência'], ['cheque', 'Cheque']];
export const nomeForma = (f) => FORMAS.find(([v]) => v === f)?.[1] ?? '';

export const cabeca = (titulo, texto, ...acoes) => h('div.cabeca', {}, h('div', {}, h('h1', {}, titulo), texto && h('p', {}, texto)), acoes.length > 0 && h('div.acoes', {}, acoes));
export const bloco = (titulo, extra, ...filhos) => h('section.bloco', {}, h('header', {}, h('h2', {}, titulo), extra), filhos);
export const vazio = (texto, ...acoes) => h('div.vazio', {}, h('p', {}, texto), acoes.length > 0 && h('div.acoes', {}, acoes));
export const botao = (texto, aoClicar, { classe = '', desenho, ...resto } = {}) => h('button.botao', { type: 'button', classe, onclick: aoClicar, ...resto }, desenho && icone(desenho), texto);
export const selo = (nome, sai) => h(`span.selo${sai ? '.sai' : ''}`, {}, icone(nome));

/** colunas: [titulo, celula(linha), numero?, classe?] */
export function tabela(colunas, linhas, { aoAbrir, rodape } = {}) {
  return h('div.rolagem', {}, h('table', {},
    h('thead', {}, h('tr', {}, colunas.map(([t, , n, c]) => h('th', { classe: `${n ? 'n' : ''} ${c ?? ''}`, scope: 'col' }, t)))),
    h('tbody', {}, linhas.map((l) => h('tr', { classe: aoAbrir ? 'abre' : '', onclick: aoAbrir && ((e) => { if (!e.target.closest('a, button, input')) aoAbrir(l); }) },
      colunas.map(([, f, n, c], i) => {
        const v = f(l);
        // A primeira coluna vira botão para abrir também pelo teclado.
        return h('td', { classe: `${n ? 'n' : ''} ${c ?? ''}` }, aoAbrir && i === 0 ? h('button.limpo', { type: 'button', onclick: () => aoAbrir(l) }, v) : v);
      })))),
    rodape && h('tfoot', {}, h('tr', {}, rodape.map((v, i) => h('td', { classe: `${colunas[i][2] ? 'n' : ''} ${colunas[i][3] ?? ''}` }, v))))));
}
export const resumo = (itens) => h('dl.resumo', {}, itens.map(([t, v]) => h('div', {}, h('dt', {}, t), h('dd', {}, v))));

/** Escolha de período usada em Dinheiro, Compra e venda e Relatórios. */
export function periodo(atual, aoMudar) {
  const m = hoje().slice(0, 7);
  const passado = somarMeses(m, -1);
  const prontos = {
    hoje: [hoje(), hoje()], semana: [somarDias(hoje(), -((comoData(hoje()).getDay() + 6) % 7)), hoje()], mes: [`${m}-01`, fimDoMes(m)], passado: [`${passado}-01`, fimDoMes(passado)],
    tres: [`${somarMeses(m, -2)}-01`, fimDoMes(m)], ano: [`${m.slice(0, 4)}-01-01`, `${m.slice(0, 4)}-12-31`],
  };
  const qual = Object.entries(prontos).find(([, [a, b]]) => a === atual.de && b === atual.ate)?.[0] ?? 'outro';
  const lista = campo('Período', 'periodo', { tipo: 'lista', valor: qual, opcoes: [['hoje', 'Hoje'], ['semana', 'Esta semana'], ['mes', 'Este mês'], ['passado', 'Mês passado'], ['tres', 'Últimos 3 meses'], ['ano', 'Este ano'], ['outro', 'Escolher datas']],
    onchange: (e) => { const p = prontos[e.target.value]; if (p) aoMudar({ de: p[0], ate: p[1] }); else for (const x of datas) x.hidden = false; } });
  const mudou = () => { const [de, ate] = datas.map((x) => x.querySelector('input').value); if (de && ate) aoMudar({ de, ate }); };
  const datas = [campo('De', 'de', { tipo: 'data', valor: atual.de, onchange: mudou }), campo('Até', 'ate', { tipo: 'data', valor: atual.ate, onchange: mudou })];
  for (const x of datas) x.hidden = qual !== 'outro';
  return [lista, ...datas];
}
export const mesAtual = () => { const m = hoje().slice(0, 7); return { de: `${m}-01`, ate: fimDoMes(m) }; };

export const linkZap = (telefone, texto = '') => {
  let n = String(telefone ?? '').replace(/\D/g, '');
  if (n.length === 10 || n.length === 11) n = `55${n}`;
  return `https://wa.me/${n.length >= 12 ? n : ''}?text=${encodeURIComponent(texto)}`;
};
export const botaoZap = (telefone, texto, rotulo = 'WhatsApp', classe = '') => h('a.botao', { href: linkZap(telefone, texto), target: '_blank', rel: 'noopener noreferrer', classe }, icone('zap'), rotulo);

export function imprimir() {
  const janelaAberta = !!document.querySelector('dialog[open]');
  document.body.classList.toggle('imprimindo', janelaAberta);
  window.print();
  document.body.classList.remove('imprimindo');
}
export { dinheiro };
