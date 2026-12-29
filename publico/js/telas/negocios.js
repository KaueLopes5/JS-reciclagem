import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, cabeca, tabela, resumo, vazio, botao, campo, periodo, mesAtual, dinheiro, dataBr } from '../ui.js';
import { abrirNegocio, verNegocio } from '../formularios.js';

const filtro = { ...mesAtual(), tipo: '' };

const sinal = (n) => h(`span.sinal${n.tipo === 'compra' ? '.sai' : ''}`, {}, n.tipo === 'compra' ? 'Compra' : 'Venda');

export async function telaNegocios() {
  const lista = await api.ver('negocios', { ...filtro, limite: 1000 });
  const soma = (t) => lista.filter((n) => n.tipo === t).reduce((s, n) => s + n.total, 0);
  const mudar = (x) => { Object.assign(filtro, x); recarregar(); };
  return [
    cabeca('Compra e venda', 'Tudo que passou pela balança.', botao('Comprei', () => abrirNegocio({ tipo: 'compra' }), { classe: 'cheio', desenho: 'mais' }), botao('Vendi', () => abrirNegocio({ tipo: 'venda' }), { classe: 'cheio', desenho: 'mais' })),
    h('div.filtros', {}, periodo(filtro, mudar), campo('Mostrar', 'tipo', { tipo: 'lista', valor: filtro.tipo, opcoes: [['', 'Compras e vendas'], ['compra', 'Só compras'], ['venda', 'Só vendas']], onchange: (e) => mudar({ tipo: e.target.value }) }),
      lista.length > 0 && h('a.botao', { href: api.link('exportar/negocios', { de: filtro.de, ate: filtro.ate }) }, 'Baixar para Excel')),
    h('section.bloco', {},
      lista.length ? [resumo([['Comprado', dinheiro(soma('compra'))], ['Vendido', dinheiro(soma('venda'))], ['Registros', lista.length]]),
        tabela([
          ['Data', (n) => dataBr(n.data)], ['Tipo', (n) => sinal(n), 0, 'some'],
          ['Cliente', (n) => [n.contato ?? h('span.suave', {}, 'Sem cliente'), h('span.so-celular.menor', {}, sinal(n), n.em_aberto > 0 && `, falta ${dinheiro(n.em_aberto)}`)]], ['Materiais', (n) => n.materiais, 0, 'some'],
          ['Total', (n) => dinheiro(n.total), 1], ['', (n) => (n.em_aberto ? h('span.etiqueta.hoje', {}, `Falta ${dinheiro(n.em_aberto)}`) : h('span.etiqueta.bom', {}, 'Pago')), 0, 'some'],
        ], lista, { aoAbrir: (n) => verNegocio(n.id) })]
        : vazio('Nenhuma compra ou venda nesse período.', botao('Registrar agora', () => abrirNegocio(), { classe: 'cheio' }))),
  ];
}
