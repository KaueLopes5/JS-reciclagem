import { api } from '../api.js';
import { recarregar, irPara } from '../rota.js';
import { h, icone, bloco, vazio, botao, botaoZap, selo, etiquetaData, dinheiro, recado, comoData, dataBr } from '../ui.js';
import { quantidade } from '../numeros.js';
import { entrouSaiu, legenda, barras } from '../graficos.js';
import { abrirNegocio, abrirLancamento, abrirBaixa, abrirPagamento, abrirTarefa, abrirAnotacao, abrirContagem } from '../formularios.js';

const DESENHO = { pagar: ['sai', true], receber: ['entra', false], funcionario: ['pessoa', true], tarefa: ['sino', false] };

const cobranca = (p) => `Olá! Tudo bem? Passando para lembrar do valor de ${dinheiro(p.valor)}, combinado para ${dataBr(p.data)}. Obrigado!`;

function pendencia(p) {
  const [desenho, sai] = DESENHO[p.tipo];
  const acoes = {
    pagar: () => [botao('Paguei', async () => abrirBaixa(await api.ver(`lancamentos/${p.id}`)), { classe: 'pequeno' })],
    receber: () => [p.telefone && botaoZap(p.telefone, cobranca(p), 'Cobrar', 'pequeno'), botao('Recebi', async () => abrirBaixa(await api.ver(`lancamentos/${p.id}`)), { classe: 'pequeno' })],
    funcionario: () => [botao('Pagar', () => abrirPagamento(p.id), { classe: 'pequeno' })],
    tarefa: () => [botao('Fiz', async () => { await api.criar(`tarefas/${p.id}/concluir`); recado('Feito.', { acao: 'Desfazer', aoClicar: async () => { await api.criar(`tarefas/${p.id}/concluir`, { feita: false }); recarregar(); } }); recarregar(); }, { classe: 'pequeno', desenho: 'certo' })],
  }[p.tipo]();
  return h('li', {}, selo(desenho, sai),
    h('div.corpo', {}, h('b', {}, p.titulo), h('span.menor', {}, etiquetaData(p.data), h('span.suave', {}, `  ${[p.hora, p.detalhe].filter(Boolean).join(' · ')}`))),
    p.valor ? h('span.valor', {}, dinheiro(p.valor)) : null, h('div.acoes', {}, acoes));
}

const comparar = (agora, antes) => {
  if (!antes) return null;
  const p = Math.round(((agora - antes) / antes) * 100);
  return h('small', {}, p === 0 ? 'quase igual ao mês passado' : `${Math.abs(p)}% ${p > 0 ? 'a mais' : 'a menos'} que no mês passado`);
};

function primeirosPassos(c) {
  const passos = [
    ['precos', 'Colocar quanto paga em cada material', 'materiais/tabela'], ['clientes', 'Cadastrar os clientes e os preços combinados', 'clientes'], ['fixas', 'Cadastrar as contas de todo mês (aluguel, luz)', 'dinheiro/fixas'],
    ['funcionarios', 'Cadastrar os funcionários', 'funcionarios'], ['negocios', 'Registrar a primeira compra', 'negocios'],
  ];
  const faltam = passos.filter(([k]) => !c[k]).length;
  if (!faltam || localStorage.getItem('passos') === 'fechado') return null;
  const el = bloco('Para começar', h('button.limpo', { type: 'button', onclick: () => { localStorage.setItem('passos', 'fechado'); el.remove(); } }, 'Não mostrar mais'),
    h('p.suave', {}, 'Já usa a planilha da JS? ', h('a', { href: '#/ajustes/importar' }, 'Traga tudo dela de uma vez'), '.'),
    h('div.passos', {}, passos.map(([k, t, r]) => h('a', { href: `#/${r}` }, h('span.quadro', { 'aria-pressed': String(c[k]), 'aria-hidden': 'true' }, icone('certo')), h('span', { classe: c[k] ? 'feito' : '' }, t)))));
  return el;
}

export async function telaPainel() {
  const p = await api.ver('painel');
  const hora = new Date().getHours();
  const atrasadas = p.pendencias.filter((x) => x.faltam < 0).length;
  const deHoje = p.pendencias.filter((x) => x.faltam === 0).length;
  const frase = atrasadas ? `Tem ${atrasadas} ${atrasadas === 1 ? 'coisa atrasada' : 'coisas atrasadas'}${deHoje ? ` e ${deHoje} para hoje` : ''}.` : deHoje ? `${deHoje} ${deHoje === 1 ? 'coisa' : 'coisas'} para hoje.` : 'Nada urgente para hoje.';
  const linha = (classe, nome, valor, antes) => h('div', {}, h('dt', { classe }, nome), h('dd', {}, dinheiro(valor), antes));
  const comMovimento = p.meses.some((m) => m.entrou || m.saiu);
  return [
    h('div.cabeca', {}, h('div', {}, h('h1', {}, `${hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'}, ${p.nome.split(' ')[0]}`), h('p', {}, `${comoData(p.hoje).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase())}. ${frase}`)),
      h('div.acoes', {}, botao('Pesar e registrar', () => abrirNegocio(), { classe: 'cheio', desenho: 'balanca' }), botao('Lançar dinheiro', () => abrirLancamento(), { desenho: 'dinheiro' }), botao('Dar vale', () => abrirAnotacao('vale')))),
    h('div.grade.painel', {},
      h('div', {}, primeirosPassos(p.comecar),
        bloco('Precisa de você', h('button.limpo', { type: 'button', onclick: () => abrirTarefa() }, 'Novo lembrete'),
          p.pendencias.length ? h('ul.lista.apertada', {}, p.pendencias.slice(0, 12).map(pendencia)) : vazio('Nada para pagar, receber ou lembrar nos próximos 7 dias.'),
          p.pendencias.length > 12 && h('p', {}, h('a', { href: '#/agenda' }, `Ver mais ${p.pendencias.length - 12} na agenda`)))),
      h('section.visor', { 'aria-label': 'Dinheiro' }, h('div.rotulo', {}, 'Em caixa agora'), h('div.grande', {}, dinheiro(p.caixa)),
        h('dl', {}, linha('entra', 'Entrou no mês', p.mes.entrou, comparar(p.mes.entrou, p.mes_passado.entrou)), linha('sai', 'Saiu no mês', p.mes.saiu, comparar(p.mes.saiu, p.mes_passado.saiu)), linha('', p.mes.sobrou < 0 ? 'Faltou' : 'Sobrou', Math.abs(p.mes.sobrou)),
          linha('', 'Falta pagar este mês', p.a_pagar.total, p.a_pagar.vencido > 0 && h('small', {}, `${dinheiro(p.a_pagar.vencido)} já venceu`)), linha('', 'Falta receber este mês', p.a_receber.total, p.a_receber.vencido > 0 && h('small', {}, `${dinheiro(p.a_receber.vencido)} já venceu`))))),
    comMovimento && bloco('Entrou e saiu nos últimos 6 meses', legenda(), entrouSaiu(p.meses)),
    comMovimento && h('div.grade.dois', {},
      bloco('Material comprado este mês', h('a', { href: '#/relatorios' }, 'Ver relatório'), p.comprados.length ? barras(p.comprados.map((m) => ({ nome: m.nome, total: m.total, detalhe: `${quantidade(m.qtd)} ${m.unidade}` })), { sai: true }) : vazio('Nenhuma compra este mês.')),
      bloco('No pátio', h('span.suave', {}, `Vale ${dinheiro(p.estoque.valor)} pelo que foi pago`),
        p.estoque.negativos.map((m) => h('p.aviso', {}, `${m.nome} está com ${quantidade(m.estoque)} ${m.unidade}: saiu mais do que entrou. `, h('button.limpo', { type: 'button', onclick: () => abrirContagem(m) }, 'Acertar'))),
        p.estoque.itens.length ? h('ul.lista', {}, p.estoque.itens.map((m) => h('li', {}, h('a.corpo', { href: `#/materiais/${m.id}` }, m.nome), h('span.valor', {}, `${quantidade(m.estoque)} ${m.unidade}`)))) : vazio('Nenhum material no pátio pelo sistema.', botao('Ver materiais', () => irPara('materiais'))))),
  ];
}
