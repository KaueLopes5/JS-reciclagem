import { api } from '../api.js';
import { recarregar, irPara } from '../rota.js';
import { h, cabeca, bloco, tabela, resumo, vazio, botao, recado, dinheiro, dataBr } from '../ui.js';
import { quantidade, preco, paraCampo, lerNumero } from '../numeros.js';
import { abrirMaterial, abrirContagem, verNegocio } from '../formularios.js';

const semPreco = () => h('span.suave', {}, 'sem preço');

async function lista() {
  const todos = await api.ver('materiais');
  return [
    cabeca('Materiais', 'Quanto paga, por quanto vende e quanto tem no pátio.', todos.length > 0 && botao('Mudar preços', () => irPara('materiais/tabela'), { desenho: 'lapis' }), botao('Novo material', () => abrirMaterial(), { classe: 'cheio', desenho: 'mais' })),
    h('section.bloco', {}, todos.length ? [
      tabela([['Material', (m) => m.nome], ['Eu pago', (m) => (m.preco_compra ? preco(m.preco_compra) : semPreco()), 1], ['Eu vendo', (m) => (m.preco_venda ? preco(m.preco_venda) : semPreco()), 1], ['Ganho por medida', (m) => (m.preco_compra && m.preco_venda ? preco(m.preco_venda - m.preco_compra) : ''), 1, 'some'],
        ['No pátio', (m) => h(m.estoque < 0 ? 'span.etiqueta.atraso' : 'span', {}, `${quantidade(m.estoque)} ${m.unidade}`), 1]], todos, { aoAbrir: (m) => irPara(`materiais/${m.id}`) }),
      h('p', {}, h('a', { href: api.link('exportar/estoque') }, 'Baixar para Excel')),
    ] : vazio('Nenhum material cadastrado.', botao('Cadastrar', () => abrirMaterial(), { classe: 'cheio' }))),
  ];
}

/** Todos os preços de uma vez, para o dia em que a tabela muda. */
async function precosEmLote() {
  const todos = await api.ver('materiais');
  const campos = [];
  const entrada = (m, qual, rotulo) => {
    const el = h('input.entrada', { inputmode: 'decimal', 'aria-label': `${rotulo} ${m.nome}`, autocomplete: 'off' });
    el.value = m[qual] ? paraCampo(m[qual]) : '';
    campos.push({ m, qual, el });
    return el;
  };
  const salvar = async () => {
    const mudou = new Map();
    for (const { m, qual, el } of campos) {
      const n = el.value.trim() ? lerNumero(el.value) : 0;
      if (n === null || n < 0) { el.classList.add('falta'); el.focus(); return recado('Escreva o preço assim: 0,70', { erro: true }); }
      el.classList.remove('falta');
      const v = Math.round(n * 10000) / 100;
      if (Math.abs(v - m[qual]) > 0.001) mudou.set(m.id, { ...m, ...mudou.get(m.id), [qual]: v });
    }
    for (const m of mudou.values()) await api.mudar(`materiais/${m.id}`, m);
    recado(mudou.size ? `Preço de ${mudou.size} ${mudou.size === 1 ? 'material mudado' : 'materiais mudados'}.` : 'Nada mudou.');
    return irPara('materiais');
  };
  return [
    cabeca('Mudar preços', 'Preço normal, para quem não tem preço combinado.', botao('Cancelar', () => irPara('materiais')), botao('Salvar preços', () => salvar().catch((e) => recado(e.message, { erro: true })), { classe: 'cheio' })),
    h('section.bloco', {}, tabela([['Material', (m) => h('span', {}, m.nome, h('span.suave.menor', {}, `  por ${m.unidade}`))], ['Eu pago', (m) => entrada(m, 'preco_compra', 'Eu pago'), 1], ['Eu vendo', (m) => entrada(m, 'preco_venda', 'Eu vendo'), 1]], todos)),
  ];
}

async function ficha(id) {
  const m = await api.ver(`materiais/${id}`);
  return [
    h('p', {}, h('a', { href: '#/materiais' }, 'Todos os materiais')),
    cabeca(m.nome, m.obs, botao('Contar pátio', () => abrirContagem(m)), botao('Mudar', () => abrirMaterial(m), { desenho: 'lapis' })),
    h('section.bloco', {}, resumo([['Eu pago', m.preco_compra ? preco(m.preco_compra) : '–'], ['Eu vendo', m.preco_venda ? preco(m.preco_venda) : '–'], ['No pátio', `${quantidade(m.estoque)} ${m.unidade}`], ['Custo médio', m.comprado ? preco(Math.round(m.custo_medio)) : '–'], ['Já comprou', `${quantidade(m.comprado)} ${m.unidade}`], ['Já vendeu', `${quantidade(m.vendido)} ${m.unidade}`]])),
    h('div.grade.dois', {},
      bloco('Preços combinados', null, m.especiais.length ? tabela([['Cliente', (e) => e.contato], ['Quando', (e) => (e.operacao === 'compra' ? 'eu compro' : 'eu vendo')], ['Preço', (e) => preco(e.preco), 1]], m.especiais, { aoAbrir: (e) => irPara(`clientes/${e.contato_id}`) }) : vazio('Nenhum cliente tem preço diferente neste material.')),
      bloco('Últimas entradas e saídas', null, m.movimentos.length ? tabela([['Data', (x) => dataBr(x.data)], ['O que foi', (x) => (x.tipo === 'ajuste' ? x.motivo : `${x.tipo === 'compra' ? 'Compra' : 'Venda'}${x.contato ? `, ${x.contato}` : ''}`)], ['Quantidade', (x) => `${x.tipo === 'venda' ? '−' : x.qtd < 0 ? '−' : '+'} ${quantidade(Math.abs(x.qtd))}`, 1], ['Total', (x) => (x.total ? dinheiro(x.total) : ''), 1, 'some']], m.movimentos, { aoAbrir: (x) => (x.negocio_id ? verNegocio(x.negocio_id) : recarregar()) }) : vazio('Ainda não passou nada deste material.'))),
  ];
}
export const telaMateriais = (qual) => (qual === 'tabela' ? precosEmLote() : qual ? ficha(qual) : lista());
