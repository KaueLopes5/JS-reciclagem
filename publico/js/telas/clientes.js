import { api } from '../api.js';
import { recarregar, irPara } from '../rota.js';
import { h, cabeca, bloco, tabela, resumo, vazio, botao, botaoZap, campo, recado, dinheiro, dataBr, escolha } from '../ui.js';
import { preco, paraCampo, lerNumero } from '../numeros.js';
import { abrirContato, abrirNegocio, abrirBaixa, verNegocio } from '../formularios.js';

const TIPO = { fornecedor: 'Me vende', comprador: 'Compra de mim', ambos: 'Vende e compra' };
const semAcento = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

async function lista() {
  const todos = await api.ver('contatos');
  const corpo = h('div');
  const mostrar = (busca = '') => {
    const achados = todos.filter((c) => semAcento(`${c.nome} ${c.telefone} ${c.endereco}`).includes(semAcento(busca)));
    corpo.replaceChildren(achados.length ? tabela([['Nome', (c) => c.nome], ['Tipo', (c) => TIPO[c.tipo], 0, 'some'], ['Telefone', (c) => c.telefone, 0, 'some'], ['Último negócio', (c) => dataBr(c.ultimo) || h('span.suave', {}, 'nenhum'), 0, 'some'],
      ['Em aberto', (c) => [c.me_deve > 0 && h('span.etiqueta.bom', {}, `Me deve ${dinheiro(c.me_deve)}`), c.eu_devo > 0 && h('span.etiqueta.hoje', {}, `Devo ${dinheiro(c.eu_devo)}`)], 1]].map(([t, f, ...r]) => [t, (c) => { const v = f(c); return Array.isArray(v) ? h('span', {}, v) : v; }, ...r]), achados, { aoAbrir: (c) => irPara(`clientes/${c.id}`) }) : vazio(`Ninguém com "${busca}".`));
  };
  mostrar();
  return [
    cabeca('Clientes', 'Quem vende material para você e quem compra de você.', botao('Novo cliente', () => abrirContato(), { classe: 'cheio', desenho: 'mais' })),
    todos.length ? [h('div.filtros', {}, campo('Procurar', 'busca', { type: 'search', placeholder: 'Nome, telefone ou bairro', classe: 'cresce', oninput: (e) => mostrar(e.target.value) })), h('section.bloco', {}, corpo)]
      : h('section.bloco', {}, vazio('Cadastre os clientes uma vez, com o preço combinado de cada um. Depois é só escolher o nome na hora de pesar.', botao('Cadastrar o primeiro', () => abrirContato(), { classe: 'cheio' }), h('a.botao', { href: '#/ajustes/importar' }, 'Trazer da planilha'))),
  ];
}

let operacao = null;
/** Tabela de preços do cliente: em branco vale o normal. */
function precosDoCliente(c, materiais) {
  const atual = operacao ?? (c.tipo === 'comprador' ? 'venda' : 'compra');
  const combinado = (m) => c.precos.find((p) => p.material_id === m.id && p.operacao === atual)?.preco ?? null;
  const guardar = async (m, el) => {
    const texto = el.value.trim();
    const n = texto ? lerNumero(texto) : null;
    if (texto && !(n > 0)) { el.classList.add('falta'); return recado('Escreva o preço assim: 0,70', { erro: true }); }
    el.classList.remove('falta');
    const v = n === null ? null : Math.round(n * 10000) / 100;
    if (v === combinado(m)) return undefined;
    try {
      await api.mudar('precos', { contato_id: c.id, material_id: m.id, operacao: atual, preco: v });
      c.precos = c.precos.filter((p) => !(p.material_id === m.id && p.operacao === atual));
      if (v !== null) c.precos.push({ material_id: m.id, operacao: atual, preco: v });
      recado(v === null ? `${m.nome} voltou para o preço normal.` : `${m.nome} a ${preco(v)}. Guardado.`);
    } catch (e) { recado(e.message, { erro: true }); }
    return undefined;
  };
  return bloco('Preço combinado', c.tipo === 'ambos' && escolha('operacao', [['compra', 'Quando eu compro'], ['venda', 'Quando eu vendo']], atual, { rotulo: 'Tipo de preço', aoMudar: (v) => { operacao = v; recarregar(); } }),
    h('p.suave', {}, 'Só preencha o que for diferente do normal. Guarda sozinho.'),
    materiais.length ? tabela([['Material', (m) => m.nome], ['Normal', (m) => { const n = atual === 'compra' ? m.preco_compra : m.preco_venda; return n ? preco(n) : '–'; }, 1],
      ['Combinado', (m) => { const el = h('input.entrada', { inputmode: 'decimal', autocomplete: 'off', 'aria-label': `Preço combinado de ${m.nome}`, placeholder: 'normal', onchange: () => guardar(m, el) }); el.value = paraCampo(combinado(m)); return el; }, 1]], materiais) : vazio('Cadastre os materiais primeiro.'));
}

async function ficha(id) {
  const [c, materiais] = await Promise.all([api.ver(`contatos/${id}`), api.ver('materiais')]);
  return [
    h('p', {}, h('a', { href: '#/clientes' }, 'Todos os clientes')),
    cabeca(c.nome, [TIPO[c.tipo], c.telefone, c.endereco].filter(Boolean).join(' · '), botao('Mudar', () => abrirContato(c), { desenho: 'lapis' }), c.telefone && botaoZap(c.telefone, ''), botao('Pesar e registrar', () => abrirNegocio({ contato_id: c.id, tipo: c.tipo === 'comprador' ? 'venda' : 'compra' }), { classe: 'cheio', desenho: 'balanca' })),
    c.obs && h('p.aviso.bom', {}, c.obs),
    h('div.grade.dois', {}, precosDoCliente(c, materiais),
      h('div', {},
        c.pendentes.length > 0 && bloco('Em aberto', null, h('ul.lista.apertada', {}, c.pendentes.map((l) => h('li', {}, h('div.corpo', {}, h('b', {}, l.tipo === 'entrada' ? 'Me deve' : 'Eu devo'), h('span.suave.menor', {}, `${l.descricao}, para ${dataBr(l.vencimento)}`)), h('span.valor', {}, dinheiro(l.valor)), botao(l.tipo === 'entrada' ? 'Recebi' : 'Paguei', () => abrirBaixa({ ...l, contato: c.nome }), { classe: 'pequeno' }))))),
        bloco('Histórico', null, c.negocios.length ? [resumo([['Já comprei dele', dinheiro(c.total_comprado)], ['Já vendi para ele', dinheiro(c.total_vendido)]]),
          tabela([['Data', (n) => dataBr(n.data)], ['Material', (n) => `${n.tipo === 'compra' ? 'Compra' : 'Venda'}: ${n.materiais}`], ['Total', (n) => dinheiro(n.total), 1]], c.negocios, { aoAbrir: (n) => verNegocio(n.id) })] : vazio('Nenhum negócio com este cliente ainda.')))),
  ];
}
export const telaClientes = (id) => (id ? ficha(id) : lista());
