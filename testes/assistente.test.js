import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, gravarConfig } from '../servidor/banco.js';
import { fixarHoje } from '../servidor/util.js';
import { contatos, materiais, precos } from '../servidor/cadastros.js';
import { negocios } from '../servidor/negocios.js';
import { lancamentos, idCategoria } from '../servidor/financeiro.js';
import { funcionarios } from '../servidor/funcionarios.js';
import { tarefas, notas } from '../servidor/agenda.js';
import { responderDireto, numerosConferem, emIngles } from '../servidor/assistente.js';

before(() => {
  fixarHoje('2026-12-29');
  abrir(':memory:');
  gravarConfig('saldo_inicial', 500000);
  const ze = contatos.salvar({ nome: 'Oficina do Zé', tipo: 'ambos', telefone: '(11) 90000-0002' }).id;
  contatos.salvar({ nome: 'Mercado Bom Preço' });
  const cobre = materiais.salvar({ nome: 'Cobre', preco_compra: 3800, preco_venda: 4600 }).id;
  precos.combinar({ contato_id: ze, material_id: cobre, operacao: 'compra', preco: 4000 });
  negocios.salvar({ tipo: 'compra', data: '2026-12-10', contato_id: ze, itens: [{ material_id: cobre, qtd: 5, preco: 4000 }], situacao: 'pago' });
  lancamentos.salvar({ tipo: 'saida', descricao: 'Diesel', valor: 25000, pago_em: '2026-11-15', categoria_id: idCategoria('combustivel') });
  lancamentos.salvar({ tipo: 'entrada', descricao: 'Frete', valor: 20000, vencimento: '2026-12-30', contato_id: ze });
  lancamentos.salvar({ tipo: 'saida', descricao: 'Aluguel', valor: 180000, vencimento: '2027-01-10' });
  const carlos = funcionarios.salvar({ nome: 'Carlos Silva', tipo_pagamento: 'semanal', valor: 55000, dia: 4 }).id;
  funcionarios.anotar(carlos, { tipo: 'vale', valor: 10000 });
  tarefas.salvar({ titulo: 'Ligar para o contador', data: '2026-12-29', hora: '14:00' });
  notas.salvar({ texto: 'Medida da lona: 6 x 4 metros' });
});

const responde = (pergunta, ...partes) => test(pergunta, () => {
  const r = responderDireto(pergunta);
  assert.ok(r, 'ficou sem resposta');
  for (const p of partes) assert.ok(r.includes(p), `faltou "${p}" em: ${r}`);
});
responde('Quanto sobrou esse mês?', 'faltou R$ 300,00', 'saiu R$ 300,00');
responde('quanto gastei de diesel em novembro?', 'R$ 250,00', 'combustível');
responde('Quem me deve?', 'R$ 200,00', 'Oficina do Zé', '30/12/2026');
responde('o que tenho que pagar?', 'R$ 1.800,00', 'Aluguel');
responde('quanto a oficina do zé me deve?', 'deve R$ 200,00');
responde('Quanto pago no cobre?', 'R$ 38,00', 'Oficina do Zé, R$ 40,00');
responde('quanto pago no cobre pro Zé?', 'R$ 40,00', 'combinado', 'R$ 38,00');
responde('por quanto eu vendo o cobre?', 'R$ 46,00');
responde('quanto tem de cobre no pátio?', '5 kg');
responde('quanto falta pagar pro Carlos?', 'R$ 450,00', '31/12/2026', 'R$ 100,00 de vale');
responde('quanto tenho em caixa?', 'R$ 4.450,00');
responde('o que tenho para fazer hoje?', 'às 14:00', 'Ligar para o contador');
responde('qual o telefone do zé?', '(11) 90000-0002');
responde('qual a medida da lona?', '6 x 4 metros');

responde('escreve uma mensagem para cobrar o Zé', 'R$ 200,00', '30/12/2026', 'da JS Reciclagem');
responde('escreve uma mensagem para cobrar o mercado bom preço', 'não tem nada em aberto');
responde('o que devo resolver primeiro?', 'Comece por: lembrete: Ligar para o contador, para hoje', 'Frete');

test('conversa livre fica para a IA', () => {
  for (const p of ['Bom dia, tudo bem?', 'me dá uma ideia para conseguir mais clientes', 'escreve um texto de feliz natal para os clientes']) assert.equal(responderDireto(p), null, p);
});

test('número inventado pela IA é barrado', () => {
  const fontes = 'Este mês: entrou R$ 6.385,25, saiu R$ 10.586,84, vence em 05/01/2027. Papelão R$ 200,00';
  assert.equal(numerosConferem('Sobrou R$ 1.183,66.', fontes), false);
  assert.equal(numerosConferem('Entrou R$ 6.385,25 e vence dia 5.', fontes), true);
  assert.equal(numerosConferem('São R$ 200 de papelão.', fontes), true);
  assert.equal(numerosConferem('Olá! Como posso ajudar?', fontes), true);
});

test('percebe quando a IA escorrega para o inglês', () => {
  assert.equal(emIngles('Wishing you a happy new year, with love.'), true);
  assert.equal(emIngles('Feliz Natal! Obrigado pela confiança. Você pode combinar a coleta por aqui.'), false);
});
