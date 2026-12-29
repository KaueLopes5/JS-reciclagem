import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, icone, cabeca, bloco, vazio, botao, janela, botaoVoltar, recado, etiquetaData, hoje, somarDias, somarMeses, fimDoMes, nomeDoMes, comoData, dataBr, dinheiro, DIAS } from '../ui.js';
import { abrirTarefa, abrirBaixa, abrirPagamento } from '../formularios.js';

let mes = hoje().slice(0, 7);
const REPETE = { diaria: 'todo dia', semanal: 'toda semana', mensal: 'todo mês' };
const NOME = { pagar: 'Pagar', receber: 'Receber', funcionario: 'Funcionário', tarefa: 'Lembrete' };

async function abrirItem(i, tarefas) {
  if (i.tipo === 'tarefa') { const t = tarefas.find((x) => x.id === i.id); if (t) abrirTarefa(t); }
  else if (i.tipo === 'funcionario') abrirPagamento(i.id);
  else abrirBaixa(await api.ver(`lancamentos/${i.id}`));
}
const verDia = (data, itens, tarefas) => janela(`${DIAS[comoData(data).getDay()]}, ${dataBr(data)}`, (fechar) => ({
  corpo: itens.length ? h('ul.lista', {}, itens.map((i) => h('li', {}, h('div.corpo', {}, h('button.limpo', { type: 'button', onclick: () => { fechar(); abrirItem(i, tarefas); } }, i.titulo), h('span.suave.menor', {}, [NOME[i.tipo], i.hora, i.feito && 'feito'].filter(Boolean).join(' · '))), i.valor && h('span.valor', {}, dinheiro(i.valor))))) : h('p.suave', {}, 'Nada marcado neste dia.'),
  rodape: [botaoVoltar(fechar, 'Fechar'), botao('Lembrete neste dia', () => { fechar(); abrirTarefa({ data }); }, { classe: 'cheio' })],
}));

function calendario(itens, tarefas) {
  const primeiro = `${mes}-01`;
  const inicio = somarDias(primeiro, -comoData(primeiro).getDay());
  const semanas = Math.ceil((comoData(primeiro).getDay() + Number(fimDoMes(mes).slice(8))) / 7);
  return h('div.mes', {}, DIAS.map((d) => h('div.dia-nome', {}, d.slice(0, 3))), Array.from({ length: semanas * 7 }, (_, k) => {
    const data = somarDias(inicio, k);
    const doDia = itens.filter((i) => i.data === data);
    return h('button.dia', { type: 'button', classe: `${data.slice(0, 7) === mes ? '' : 'fora'} ${data === hoje() ? 'hoje' : ''}`, 'aria-label': `${dataBr(data)}, ${doDia.length} ${doDia.length === 1 ? 'item' : 'itens'}`, onclick: () => verDia(data, doDia, tarefas) },
      h('b', {}, Number(data.slice(8))), doDia.slice(0, 3).map((i) => h('span.item', { classe: `${['pagar', 'funcionario'].includes(i.tipo) ? 'sai' : ''} ${i.tipo === 'tarefa' ? 'tarefa' : ''} ${i.feito ? 'feito' : ''}` }, i.titulo)), doDia.length > 3 && h('span.suave.some', {}, `mais ${doDia.length - 3}`));
  }));
}

const linha = (t, feita) => h('li', { classe: feita ? 'feita' : '' },
  h('button.quadro', { type: 'button', 'aria-pressed': String(!!feita), 'aria-label': feita ? `Desmarcar ${t.titulo}` : `Marcar ${t.titulo} como feito`, onclick: async () => { const r = await api.criar(`tarefas/${t.id}/concluir`, { feita: !feita }); recado(feita ? 'Voltou para a lista.' : r.proxima ? `Feito. O próximo é em ${dataBr(r.proxima)}.` : 'Feito.'); recarregar(); } }, icone('certo')),
  h('div.corpo', {}, h('b', {}, t.titulo), h('span.menor', {}, feita ? h('span.suave', {}, `Feito em ${dataBr(t.feita_em)}`) : [t.data && etiquetaData(t.data), h('span.suave', {}, `  ${[t.hora, REPETE[t.repetir], t.importante && 'importante', t.detalhes].filter(Boolean).join(' · ')}`)])),
  !feita && h('button.redondo', { type: 'button', 'aria-label': `Mudar ${t.titulo}`, onclick: () => abrirTarefa(t) }, icone('lapis')));

export async function telaAgenda() {
  const [itens, { abertas, feitas }] = await Promise.all([api.ver('calendario', { mes }), api.ver('tarefas')]);
  const andar = (n) => { mes = n ? somarMeses(mes, n) : hoje().slice(0, 7); recarregar(); };
  return [
    cabeca('Agenda', 'Lembretes, contas e dias de pagamento no mesmo lugar.', botao('Novo lembrete', () => abrirTarefa(), { classe: 'cheio', desenho: 'mais' })),
    bloco('Lembretes', null, abertas.length ? h('ul.lista', {}, abertas.map((t) => linha(t, false))) : vazio('Nenhum lembrete em aberto. O que estiver na cabeça, anote aqui.'), feitas.length > 0 && h('details', {}, h('summary', {}, 'O que já foi feito'), h('ul.lista', {}, feitas.map((t) => linha(t, true))))),
    bloco(nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase()), h('div.acoes', {}, h('button.redondo', { type: 'button', 'aria-label': 'Mês anterior', onclick: () => andar(-1) }, icone('volta')), botao('Hoje', () => andar(0), { classe: 'pequeno' }), h('button.redondo', { type: 'button', 'aria-label': 'Próximo mês', onclick: () => andar(1) }, icone('seta'))), calendario(itens, abertas)),
  ];
}
