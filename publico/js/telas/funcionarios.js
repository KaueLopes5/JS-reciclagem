import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, icone, cabeca, bloco, tabela, resumo, vazio, botao, botaoZap, confirmar, recado, dinheiro, dataBr, quando, selo, nomeForma } from '../ui.js';
import { quantidade } from '../numeros.js';
import { abrirFuncionario, abrirAnotacao, abrirPagamento, verPagamento, textoEvento, somaEvento } from '../formularios.js';

const COMO = { mensal: 'por mês', quinzenal: 'por quinzena', semanal: 'por semana', diaria: 'por dia' };

async function lista() {
  const todos = await api.ver('funcionarios');
  return [
    cabeca('Funcionários', 'Vales, dias trabalhados e pagamentos.', botao('Novo funcionário', () => abrirFuncionario(), { classe: 'cheio', desenho: 'mais' })),
    h('section.bloco', {}, todos.length ? [
      resumo([['Falta pagar', dinheiro(todos.reduce((s, f) => s + Math.max(f.a_pagar, 0), 0))], ['Vales em aberto', dinheiro(todos.reduce((s, f) => s + f.vales, 0))]]),
      h('ul.lista.apertada', {}, todos.map((f) => h('li', {}, selo('pessoa'),
        h('div.corpo', {}, h('a.forte', { href: `#/funcionarios/${f.id}` }, f.nome), h('span.suave.menor', {}, [f.funcao, `${dinheiro(f.valor)} ${COMO[f.tipo_pagamento]}`, f.tipo_pagamento === 'diaria' ? `${quantidade(f.diarias)} dias em aberto` : `recebe ${quando(f.proximo_pagamento, { venceu: true }).toLowerCase()}`].filter(Boolean).join(' · '))),
        h('span.valor', {}, dinheiro(Math.max(f.a_pagar, 0))),
        h('div.acoes', {}, f.tipo_pagamento === 'diaria' && botao('Trabalhou', () => abrirAnotacao('diaria', f), { classe: 'pequeno' }), botao('Vale', () => abrirAnotacao('vale', f), { classe: 'pequeno' }), botao('Pagar', () => abrirPagamento(f.id), { classe: 'pequeno cheio' }))))),
    ] : vazio('Cadastre quem trabalha com você. O sistema lembra o dia do pagamento e desconta os vales sozinho.', botao('Cadastrar o primeiro', () => abrirFuncionario(), { classe: 'cheio' }))),
  ];
}

async function ficha(id) {
  const f = await api.ver(`funcionarios/${id}`);
  const apagar = async (e) => { if (!(await confirmar('Apagar esta anotação?', `${textoEvento(e)}, ${dinheiro(e.valor)}.${e.tipo === 'vale' ? ' O dinheiro volta para o caixa.' : ''}`, 'Apagar'))) return; await api.apagar(`eventos/${e.id}`); recado('Apagado.'); recarregar(); };
  return [
    h('p', {}, h('a', { href: '#/funcionarios' }, 'Todos os funcionários')),
    cabeca(f.nome, [f.funcao, `${dinheiro(f.valor)} ${COMO[f.tipo_pagamento]}`].filter(Boolean).join(', '), botao('Mudar', () => abrirFuncionario(f), { desenho: 'lapis' }), f.telefone && botaoZap(f.telefone, ''), botao('Pagar', () => abrirPagamento(id), { classe: 'cheio' })),
    h('div.grade.dois', {},
      bloco('Para o próximo pagamento', f.proximo_pagamento && h('span.suave', {}, quando(f.proximo_pagamento, { venceu: true })),
        resumo([['Vai receber', dinheiro(Math.max(f.a_pagar, 0))], ['Vales', dinheiro(f.vales)]]),
        h('div.acoes', {}, [['vale', 'Vale'], ['diaria', 'Dias'], ['falta', 'Falta'], ['extra', 'Extra'], ['desconto', 'Desconto']].map(([t, n]) => botao(n, () => abrirAnotacao(t, f), { classe: 'pequeno', desenho: 'mais' }))),
        f.a_pagar < 0 && h('p.aviso', {}, `Os vales passam do que tem para receber em ${dinheiro(-f.a_pagar)}.`),
        f.abertos.length > 0 && h('ul.lista', {}, f.abertos.map((e) => h('li', {}, h('div.corpo', {}, h('span', {}, textoEvento(e)), h('span.suave.menor', {}, dataBr(e.data))), h('span.valor', {}, `${somaEvento(e) ? '+' : '−'} ${dinheiro(e.valor)}`), h('button.redondo', { type: 'button', 'aria-label': 'Apagar anotação', onclick: () => apagar(e) }, icone('lixo')))))),
      bloco('Dados', null, h('ul.lista', {}, [['Telefone', f.telefone], ['Chave Pix', f.pix], ['CPF', f.documento], ['Começou em', dataBr(f.admissao)], ['Último pagamento', dataBr(f.ultimo_pagamento)], ['Observação', f.obs]].filter(([, v]) => v).map(([t, v]) => h('li', {}, h('span.corpo.suave', {}, t), h('span', {}, v)))))),
    bloco('Pagamentos', null, f.pagamentos.length ? tabela([['Data', (p) => dataBr(p.data)], ['Salário e extras', (p) => dinheiro(p.base + p.extras), 1, 'some'], ['Vales e descontos', (p) => dinheiro(p.vales + p.descontos), 1, 'some'], ['Como', (p) => nomeForma(p.forma), 0, 'some'], ['Recebeu', (p) => dinheiro(p.total), 1]], f.pagamentos, { aoAbrir: (p) => verPagamento(p.id) }) : vazio('Nenhum pagamento ainda.')),
  ];
}
export const telaFuncionarios = (id) => (id ? ficha(id) : lista());
