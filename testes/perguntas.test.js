// Perguntas sobre clientes, preços e dinheiro, e cadastros feitos conversando.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, um } from '../servidor/banco.js';
import { fixarHoje } from '../servidor/util.js';
import { contatos, materiais, precos } from '../servidor/cadastros.js';
import { negocios } from '../servidor/negocios.js';
import { lancamentos } from '../servidor/financeiro.js';
import { responderDireto, entender } from '../servidor/assistente.js';

const id = {};
before(() => {
  fixarHoje('2026-12-29'); // terça-feira
  abrir(':memory:');
  for (const [k, nome, tipo] of [['ze', 'Oficina do Zé', 'ambos'], ['mercado', 'Mercado Bom Preço', 'fornecedor'], ['metais', 'Metais União', 'comprador'], ['aparas', 'Aparas Paulista', 'comprador']]) id[k] = contatos.salvar({ nome, tipo }).id;
  for (const [k, nome, preco_compra, preco_venda] of [['cobre', 'Cobre', 3800, 4600], ['papelao', 'Papelão', 60, 95]]) id[k] = materiais.salvar({ nome, preco_compra, preco_venda }).id;
  const negocio = (tipo, data, cliente, material, qtd, preco) => negocios.salvar({ tipo, data, contato_id: id[cliente], itens: [{ material_id: id[material], qtd, preco }], situacao: 'pago', forma: 'pix' });
  negocio('compra', '2026-12-05', 'ze', 'cobre', 10, 3800);
  negocio('compra', '2026-12-29', 'mercado', 'papelao', 100, 60);
  negocio('venda', '2026-12-20', 'metais', 'cobre', 8, 4600);
  negocio('venda', '2026-12-29', 'aparas', 'papelao', 90, 100);
  lancamentos.salvar({ tipo: 'entrada', descricao: 'Frete', valor: 5000, pago_em: '2026-12-29', forma: 'dinheiro' });
  precos.combinar({ contato_id: id.metais, material_id: id.cobre, operacao: 'venda', preco: 4750 });
});

const responde = (pergunta, ...partes) => test(pergunta, () => {
  assert.equal(entender(pergunta), null, 'pergunta não pode virar registro');
  const r = responderDireto(pergunta);
  assert.ok(r, 'ficou sem resposta');
  for (const p of partes) assert.ok(r.includes(p), `faltou "${p}" em: ${r}`);
});
responde('Quanto entrou hoje na conta?', 'R$ 140,00');
responde('quanto entrou no pix hoje?', 'R$ 90,00');
responde('Qual é o cliente que eu mais vendo?', 'Metais União: R$ 368,00');
responde('Qual que é o cliente que eu mais compro?', 'Oficina do Zé: R$ 380,00');
responde('quem mais me vende papelão?', 'Mercado Bom Preço');
responde('qual material eu mais compro?', 'Cobre: R$ 380,00');
responde('quanto comprei do Zé esse mês?', 'R$ 380,00', 'Oficina do Zé');
responde('quais os preços da Metais União?', 'Cobre: R$ 47,50');
responde('tenho carga amanhã?');

const propoe = (frase, tipo, confere, falta = []) => test(frase, () => {
  const p = entender(frase);
  assert.equal(p?.tipo, tipo, JSON.stringify(p));
  confere(p.dados);
  assert.deepEqual(p.falta, falta);
});
propoe('Cadastra o Cliente Oficina do Beto, Telefone 11, 98765, 4321.', 'cliente', (d) => { assert.equal(d.nome, 'Oficina do Beto'); assert.equal(d.telefone, '(11) 98765-4321'); });
propoe('novo cliente: João da Sucata, compra de mim', 'cliente', (d) => assert.equal(d.tipo, 'comprador'));
propoe('Eu quero que você cadastre o preço do cobre a R$ 48,00 para a Metais União.', 'preco', (d) => { assert.equal(d.contato_id, id.metais); assert.equal(d.operacao, 'venda'); assert.equal(d.itens[0].preco, 4800); assert.equal(d.itens[0].atual, 4750); });
propoe('coloca o cobre a trinta e oito e cinquenta para o Zé, eu pago', 'preco', (d) => { assert.equal(d.contato_id, id.ze); assert.equal(d.operacao, 'compra'); assert.equal(d.itens[0].preco, 3850); });
propoe('cadastra o cobre a 38 e o papelão a 80 centavos pro mercado bom preço', 'preco', (d) => assert.deepEqual(d.itens.map((i) => i.preco), [3800, 80]));
propoe('muda o preço do papelão para 0,75', 'preco', (d) => assert.equal(d.contato_id, null), ['operacao']);
propoe('amanhã eu tenho três cargas na parte da manhã', 'tarefa', (d) => { assert.equal(d.titulo, 'Três cargas, de manhã'); assert.equal(d.data, '2026-12-30'); });
propoe('tenho três cargas de manhã', 'tarefa', () => {}, ['data']);
propoe('amanhã tenho três cargas: uma no mercado bom preço às 8, outra na oficina do zé às 10 e outra na metais união às 11 e meia', 'varios', (d) => assert.deepEqual(d.itens.map((i) => i.dados.hora), ['08:00', '10:00', '11:30']));

test('guardar vários preços cria o cliente e o material que faltam, ou não grava nada', () => {
  const r = precos.lote({ contato_novo: { nome: 'Ferro Velho do Tonho' }, operacao: 'venda', itens: [{ material_id: id.cobre, preco: 4900 }, { nome: 'Cobre misto', unidade: 'kg', preco: 4500 }] });
  assert.equal(r.quantos, 2);
  assert.equal(um('SELECT tipo FROM contatos WHERE id=?', r.contato_id).tipo, 'comprador');
  assert.equal(um('SELECT count(*) AS n FROM precos_especiais WHERE contato_id=?', r.contato_id).n, 2);
  assert.equal(um('SELECT preco_venda FROM materiais WHERE id=?', id.cobre).preco_venda, 4600, 'o preço normal não muda');
  const antes = um('SELECT count(*) AS n FROM contatos').n;
  assert.throws(() => precos.lote({ contato_novo: { nome: 'Outro' }, operacao: 'venda', itens: [{ material_id: id.cobre, preco: 0 }] }));
  assert.equal(um('SELECT count(*) AS n FROM contatos').n, antes);
  precos.lote({ operacao: 'compra', itens: [{ material_id: id.papelao, preco: 65 }] });
  assert.equal(um('SELECT preco_compra FROM materiais WHERE id=?', id.papelao).preco_compra, 65);
});
