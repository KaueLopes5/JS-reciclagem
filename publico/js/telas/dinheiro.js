import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, cabeca, tabela, resumo, vazio, botao, botaoZap, campo, periodo, mesAtual, dinheiro, dataBr, etiquetaData, nomeForma, recado, janela, botaoVoltar, hoje } from '../ui.js';
import { abrirLancamento, abrirBaixa, abrirFixa, verNegocio, verPagamento } from '../formularios.js';

const filtro = { ...mesAtual(), tipo: '', categoria_id: '', busca: '' };
const abas = (atual) => h('nav.abas', { 'aria-label': 'Dinheiro' }, [['', 'O que entrou e saiu'], ['pagar', 'Para pagar'], ['receber', 'Para receber'], ['fixas', 'Contas de todo mês']].map(([r, t]) =>
  h('a', { href: `#/dinheiro${r ? `/${r}` : ''}`, 'aria-current': r === atual ? 'page' : null }, t)));

/** O que veio de compra, venda ou salário abre na tela de origem. */
function abrir(l) {
  if (l.negocio_id) return verNegocio(l.negocio_id);
  if (l.pagamento_id) return verPagamento(l.pagamento_id);
  if (l.evento_id) return janela(l.descricao, (fechar) => ({ corpo: h('p', {}, `${dinheiro(l.valor)} em ${dataBr(l.pago_em)}. Para mudar ou apagar, vá em Funcionários.`), rodape: [h('a.botao', { href: '#/funcionarios', onclick: fechar }, 'Ir para Funcionários'), botaoVoltar(fechar, 'Fechar')] }));
  return abrirLancamento(l);
}

async function movimento() {
  const [lista, categorias] = await Promise.all([api.ver('lancamentos', { ...filtro, limite: 2000 }), api.ver('categorias')]);
  const soma = (t) => lista.filter((l) => l.tipo === t).reduce((s, l) => s + l.valor, 0);
  const mudar = (x) => { Object.assign(filtro, x); recarregar(); };
  const [entrou, saiu] = [soma('entrada'), soma('saida')];
  return [
    h('div.filtros', {}, periodo(filtro, mudar), campo('Mostrar', 'tipo', { tipo: 'lista', valor: filtro.tipo, opcoes: [['', 'Tudo'], ['entrada', 'Só o que entrou'], ['saida', 'Só o que saiu']], onchange: (e) => mudar({ tipo: e.target.value, categoria_id: '' }) }),
      campo('Categoria', 'categoria', { tipo: 'lista', valor: filtro.categoria_id, opcoes: [['', 'Todas'], ...categorias.filter((c) => !filtro.tipo || c.tipo === filtro.tipo).map((c) => [c.id, c.nome])], onchange: (e) => mudar({ categoria_id: e.target.value }) }),
      campo('Procurar', 'busca', { valor: filtro.busca, type: 'search', classe: 'cresce', placeholder: 'Nome ou descrição', onchange: (e) => mudar({ busca: e.target.value.trim() }) }),
      lista.length > 0 && h('a.botao', { href: api.link('exportar/dinheiro', filtro) }, 'Baixar para Excel')),
    h('section.bloco', {}, lista.length ? [
      resumo([['Entrou', dinheiro(entrou)], ['Saiu', dinheiro(saiu)], [entrou >= saiu ? 'Sobrou' : 'Faltou', dinheiro(Math.abs(entrou - saiu))]]),
      tabela([['Data', (l) => dataBr(l.pago_em)], ['O que foi', (l) => h('span', {}, l.descricao, l.contato && h('span.suave', {}, `  ${l.contato}`))], ['Categoria', (l) => l.categoria, 0, 'some'], ['Como', (l) => (l.forma ? nomeForma(l.forma) : ''), 0, 'some'],
        ['Valor', (l) => h(`span.sinal${l.tipo === 'saida' ? '.sai' : ''}`, {}, `${l.tipo === 'saida' ? '−' : '+'} ${dinheiro(l.valor)}`), 1]], lista, { aoAbrir: abrir }),
    ] : vazio('Nenhum dinheiro entrou ou saiu com esses filtros.', botao('Lançar dinheiro', () => abrirLancamento(), { classe: 'cheio' }))),
  ];
}

async function abertas(tipo) {
  const lista = await api.ver('lancamentos', { situacao: 'aberto', tipo });
  const entrada = tipo === 'entrada';
  const soma = (l) => dinheiro(l.reduce((s, x) => s + x.valor, 0));
  const texto = (l) => `Olá! Tudo bem? Passando para lembrar do valor de ${dinheiro(l.valor)}, combinado para ${dataBr(l.vencimento)}. Obrigado!`;
  return h('section.bloco', {}, lista.length ? [
    resumo([['Total', soma(lista)], ['Já venceu', soma(lista.filter((l) => l.vencimento < hoje()))], ['Quantas', lista.length]]),
    h('ul.lista.apertada', {}, lista.map((l) => h('li', {},
      h('div.corpo', {}, h('button.limpo', { type: 'button', onclick: () => abrir(l) }, l.contato && l.negocio_id ? l.contato : l.descricao), h('span.menor', {}, etiquetaData(l.vencimento), h('span.suave', {}, `  ${l.contato && l.negocio_id ? l.descricao : l.contato ?? l.categoria}`))),
      h('span.valor', {}, dinheiro(l.valor)),
      h('div.acoes', {}, entrada && l.contato_telefone && botaoZap(l.contato_telefone, texto(l), 'Cobrar', 'pequeno'), botao(entrada ? 'Recebi' : 'Paguei', () => abrirBaixa(l), { classe: 'pequeno cheio' }))))),
  ] : vazio(entrada ? 'Ninguém está devendo para você.' : 'Nenhuma conta em aberto.', botao(entrada ? 'Anotar quem me deve' : 'Anotar uma conta', () => abrirLancamento({ tipo, pago: false }), { classe: 'cheio' })));
}

async function contasFixas() {
  const lista = await api.ver('fixas');
  return h('section.bloco', {}, lista.length ? [
    resumo([['Por mês', dinheiro(lista.reduce((s, f) => s + f.valor, 0))]]),
    tabela([['Conta', (f) => f.descricao], ['Vence', (f) => `todo dia ${f.dia}`], ['Categoria', (f) => f.categoria, 0, 'some'], ['Valor', (f) => dinheiro(f.valor), 1]], lista, { aoAbrir: abrirFixa }),
  ] : vazio('Cadastre aluguel, luz, internet e o que mais se repete. Todo mês elas aparecem sozinhas para você não esquecer.', botao('Cadastrar a primeira', () => abrirFixa(), { classe: 'cheio' })));
}

export async function telaDinheiro(qual = '') {
  const novo = { '': () => botao('Lançar dinheiro', () => abrirLancamento(), { classe: 'cheio', desenho: 'mais' }), pagar: () => botao('Conta para pagar', () => abrirLancamento({ tipo: 'saida', pago: false }), { classe: 'cheio', desenho: 'mais' }), receber: () => botao('Alguém me deve', () => abrirLancamento({ tipo: 'entrada', pago: false }), { classe: 'cheio', desenho: 'mais' }), fixas: () => botao('Conta de todo mês', () => abrirFixa(), { classe: 'cheio', desenho: 'mais' }) }[qual];
  const corpo = await { '': movimento, pagar: () => abertas('saida'), receber: () => abertas('entrada'), fixas: contasFixas }[qual]?.();
  if (!corpo) { recado('Essa página não existe.', { erro: true }); return telaDinheiro(); }
  return [cabeca('Dinheiro', null, novo()), abas(qual), corpo];
}
