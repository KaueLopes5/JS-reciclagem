import { api } from '../api.js';
import { recarregar, irPara } from '../rota.js';
import { h, cabeca, bloco, tabela, resumo, vazio, botao, periodo, mesAtual, dinheiro, dataBr, imprimir } from '../ui.js';
import { quantidade } from '../numeros.js';
import { entrouSaiu, legenda, barras } from '../graficos.js';

const filtro = mesAtual();

export async function telaRelatorios() {
  const r = await api.ver('relatorio', filtro);
  const cats = (t) => r.categorias.filter((c) => c.tipo === t);
  const parado = !r.negocios && !r.categorias.length;
  const ganho = r.materiais.reduce((s, m) => s + (m.ganho ?? 0), 0);
  return [
    cabeca('Relatórios', `De ${dataBr(r.de)} até ${dataBr(r.ate)}`, h('a.botao', { href: api.link('exportar/dinheiro', filtro) }, 'Baixar para Excel'), botao('Imprimir', imprimir, { desenho: 'imprimir' })),
    h('div.filtros', {}, periodo(filtro, (p) => { Object.assign(filtro, p); recarregar(); })),
    parado ? h('section.bloco', {}, vazio('Nada registrado nesse período.')) : [
      h('section.bloco', {}, resumo([['Entrou', dinheiro(r.total.entrou)], ['Saiu', dinheiro(r.total.saiu)], [r.total.sobrou >= 0 ? 'Sobrou' : 'Faltou', dinheiro(Math.abs(r.total.sobrou))], ['Compras e vendas', r.negocios]]),
        h('p.suave', {}, r.antes.entrou || r.antes.saiu ? `No período anterior (${dataBr(r.antes.de)} a ${dataBr(r.antes.ate)}): entrou ${dinheiro(r.antes.entrou)}, saiu ${dinheiro(r.antes.saiu)}.` : 'Não tem registro do período anterior para comparar.')),
      r.meses.length > 1 && bloco('Mês a mês', legenda(), entrouSaiu(r.meses)),
      h('div.grade.dois', {}, bloco('Para onde foi o dinheiro', null, cats('saida').length ? barras(cats('saida'), { sai: true }) : vazio('Nada saiu.')), bloco('De onde veio o dinheiro', null, cats('entrada').length ? barras(cats('entrada')) : vazio('Nada entrou.'))),
      r.materiais.length > 0 && bloco('Materiais', ganho !== 0 && h('span.suave', {}, `Ganho nas vendas: ${dinheiro(ganho)}`), tabela([['Material', (m) => m.nome], ['Comprou', (m) => (m.qtd_comprada ? `${quantidade(m.qtd_comprada)} ${m.unidade}` : ''), 1], ['Pagou', (m) => (m.total_comprado ? dinheiro(m.total_comprado) : ''), 1, 'some'], ['Vendeu', (m) => (m.qtd_vendida ? `${quantidade(m.qtd_vendida)} ${m.unidade}` : ''), 1], ['Recebeu', (m) => (m.total_vendido ? dinheiro(m.total_vendido) : ''), 1, 'some'], ['Ganho', (m) => (m.ganho === null ? '' : dinheiro(m.ganho)), 1]], r.materiais, { aoAbrir: (m) => irPara(`materiais/${m.id}`) }),
        h('p.suave.menor', {}, 'O ganho compara o que recebeu na venda com o preço médio que pagou por aquele material. Não desconta combustível, salário e outras despesas.')),
      r.clientes.length > 0 && bloco('Clientes', null, tabela([['Cliente', (c) => c.nome], ['Vezes', (c) => c.vezes, 1], ['Comprei', (c) => (c.comprado ? dinheiro(c.comprado) : ''), 1], ['Vendi', (c) => (c.vendido ? dinheiro(c.vendido) : ''), 1]], r.clientes, { aoAbrir: (c) => c.id && irPara(`clientes/${c.id}`) })),
      r.funcionarios.length > 0 && bloco('Pago aos funcionários', null, barras(r.funcionarios, { sai: true })),
    ],
  ];
}
