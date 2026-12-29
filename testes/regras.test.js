import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, todos, um, gravarConfig } from '../servidor/banco.js';
import { fixarHoje } from '../servidor/util.js';
import { contatos, materiais, precos } from '../servidor/cadastros.js';
import { negocios } from '../servidor/negocios.js';
import { lancamentos, fixas, emCaixa, totais } from '../servidor/financeiro.js';
import { funcionarios, proximaData } from '../servidor/funcionarios.js';
import { tarefas, calendario } from '../servidor/agenda.js';
import { painel, pendencias } from '../servidor/painel.js';
import { relatorio, exportar } from '../servidor/relatorios.js';

let ze, cobre, papelao;
beforeEach(() => {
  fixarHoje('2026-12-29');
  abrir(':memory:');
  ze = contatos.salvar({ nome: 'Oficina do Zé', tipo: 'ambos' }).id;
  cobre = materiais.salvar({ nome: 'Cobre', unidade: 'kg', preco_compra: 3800, preco_venda: 4600 }).id;
  papelao = materiais.salvar({ nome: 'Papelão', unidade: 'kg', preco_compra: 60, preco_venda: 95 }).id;
});
const compra = (extra = {}) => negocios.salvar({ tipo: 'compra', data: '2026-12-29', contato_id: ze, itens: [{ material_id: cobre, qtd: 4.2, preco: 4000 }], situacao: 'pago', forma: 'pix', ...extra });
const falha = (fn, texto) => assert.throws(fn, (e) => e.message.includes(texto) || assert.fail(`mensagem: ${e.message}`));

test('preço combinado vale no lugar do normal, e volta quando é apagado', () => {
  assert.deepEqual(precos.valer(ze, cobre, 'compra'), { preco: 3800, especial: false });
  precos.combinar({ contato_id: ze, material_id: cobre, operacao: 'compra', preco: 4000 });
  assert.deepEqual(precos.valer(ze, cobre, 'compra'), { preco: 4000, especial: true });
  assert.equal(precos.valer(ze, cobre, 'venda').preco, 4600);
  assert.equal(precos.valer(null, cobre, 'compra').preco, 3800);
  precos.combinar({ contato_id: ze, material_id: cobre, operacao: 'compra', preco: null });
  assert.equal(precos.valer(ze, cobre, 'compra').preco, 3800);
});

test('compra paga tira do caixa e entra no estoque; excluir desfaz os dois', () => {
  gravarConfig('saldo_inicial', 100000);
  const { id, total } = compra();
  assert.equal(total, 16800);
  assert.equal(emCaixa(), 100000 - 16800);
  assert.equal(materiais.ver(cobre).estoque, 4.2);
  negocios.excluir(id);
  assert.equal(emCaixa(), 100000);
  assert.equal(materiais.ver(cobre).estoque, 0);
  assert.equal(um('SELECT COUNT(*) AS n FROM lancamentos').n, 0);
});

test('pagar só uma parte deixa o resto em aberto', () => {
  const { id } = compra({ situacao: 'parte', pago_agora: 10000, vencimento: '2027-01-10' });
  assert.equal(emCaixa(), -10000);
  const n = negocios.ver(id);
  assert.equal(n.em_aberto, 6800);
  falha(() => compra({ situacao: 'parte', pago_agora: 99999, vencimento: '2027-01-10' }), 'maior que o total');
  falha(() => compra({ situacao: 'depois' }), 'para quando');
  falha(() => negocios.salvar({ tipo: 'compra', data: '2026-12-29', itens: [{ material_id: cobre, qtd: 1, preco: 100 }] }, id), 'em partes');
  const aberto = n.parcelas.find((p) => !p.pago_em);
  falha(() => lancamentos.pagar(aberto.id, { valor: 9000 }), 'maior');
  assert.equal(lancamentos.pagar(aberto.id, { valor: 800, valor_certo: true }).falta, 6000);
  assert.equal(um('SELECT SUM(valor) AS s FROM lancamentos').s, 16800);
});

test('mudar uma compra corrige estoque e caixa', () => {
  const { id } = compra();
  negocios.salvar({ tipo: 'compra', data: '2026-12-28', contato_id: ze, itens: [{ material_id: papelao, qtd: 100, preco: 60 }], situacao: 'pago' }, id);
  assert.equal(materiais.ver(cobre).estoque, 0);
  assert.equal(materiais.ver(papelao).estoque, 100);
  assert.equal(emCaixa(), -6000);
});

test('uma compra com erro não grava nada pela metade', () => {
  falha(() => negocios.salvar({ tipo: 'compra', data: '2026-12-29', itens: [{ material_id: cobre, qtd: 1, preco: 100 }, { material_id: 999, qtd: 1, preco: 1 }] }), 'não encontrado');
  assert.equal(um('SELECT COUNT(*) AS n FROM negocios').n, 0);
  assert.equal(um('SELECT COUNT(*) AS n FROM negocio_itens').n, 0);
});

test('contagem do pátio acerta o estoque', () => {
  compra();
  assert.equal(materiais.contar(cobre, { qtd: 4 }).diferenca, -0.2);
  assert.equal(materiais.ver(cobre).estoque, 4);
});

test('ganho da venda usa o custo médio, e não é inventado sem compra', () => {
  negocios.salvar({ tipo: 'compra', data: '2026-12-01', itens: [{ material_id: cobre, qtd: 10, preco: 3000 }], situacao: 'pago' });
  negocios.salvar({ tipo: 'compra', data: '2026-12-02', itens: [{ material_id: cobre, qtd: 10, preco: 4000 }], situacao: 'pago' });
  negocios.salvar({ tipo: 'venda', data: '2026-12-03', itens: [{ material_id: cobre, qtd: 5, preco: 5000 }, { material_id: papelao, qtd: 10, preco: 95 }], situacao: 'pago' });
  const r = relatorio({ de: '2026-12-01', ate: '2026-12-31' });
  assert.deepEqual([r.antes.de, r.antes.ate], ['2026-11-01', '2026-11-30']);
  const tri = relatorio({ de: '2026-01-01', ate: '2026-03-31' }).antes; assert.deepEqual([tri.de, tri.ate], ['2025-10-01', '2025-12-31']);
  const dez = relatorio({ de: '2026-12-11', ate: '2026-12-20' }).antes; assert.deepEqual([dez.de, dez.ate], ['2026-12-01', '2026-12-10']);
  assert.equal(r.materiais.find((m) => m.nome === 'Cobre').ganho, 25000 - 17500);
  assert.equal(r.materiais.find((m) => m.nome === 'Papelão').ganho, null);
  assert.deepEqual([r.total.entrou, r.total.saiu], [25950, 70000]);
});

test('conta fixa nasce uma vez por mês, no último dia quando o mês é curto, e não volta se for apagada', () => {
  fixarHoje('2027-01-31');
  const { id } = fixas.salvar({ descricao: 'Aluguel', valor: 200000, primeiro: '2027-01-31' });
  fixas.gerar();
  const abertas = () => lancamentos.listar({ situacao: 'aberto' }).map((l) => l.vencimento);
  assert.deepEqual(abertas(), ['2027-01-31', '2027-02-28']);
  lancamentos.excluir(lancamentos.listar({ situacao: 'aberto' })[1].id);
  assert.deepEqual(abertas(), ['2027-01-31']);
  fixarHoje('2027-02-10');
  assert.deepEqual(abertas(), ['2027-01-31', '2027-03-31']);
  fixas.salvar({ descricao: 'Aluguel', valor: 220000 }, id);
  assert.deepEqual(lancamentos.listar({ situacao: 'aberto' }).map((l) => l.valor), [200000, 220000]);
  fixas.excluir(id);
  assert.deepEqual(abertas(), ['2027-01-31']);
});

test('conta de luz que veio com outro valor não deixa resto', () => {
  fixas.salvar({ descricao: 'Luz', valor: 15000, primeiro: '2026-12-30' });
  const [l] = lancamentos.listar({ situacao: 'aberto' });
  assert.equal(lancamentos.pagar(l.id, { valor: 14230, valor_certo: true }).falta, 0);
  assert.equal(emCaixa(), -14230);
  lancamentos.reabrir(l.id);
  assert.equal(lancamentos.pagar(l.id, { valor: 16210 }).falta, 0);
  assert.equal(emCaixa(), -16210);
});

test('vale sai do caixa na hora e é descontado no pagamento, sem contar duas vezes', () => {
  const { id } = funcionarios.salvar({ nome: 'Carlos', tipo_pagamento: 'mensal', valor: 200000, dia: 5 });
  funcionarios.anotar(id, { tipo: 'vale', valor: 30000 });
  funcionarios.anotar(id, { tipo: 'extra', valor: 5000 });
  funcionarios.anotar(id, { tipo: 'falta', valor: 6000 });
  assert.equal(emCaixa(), -30000);
  assert.equal(funcionarios.ver(id).proximo_pagamento, '2027-01-05');
  const p = funcionarios.pagar(id, { data: '2026-12-29', forma: 'pix' });
  assert.equal(p.total, 200000 + 5000 - 6000 - 30000);
  assert.equal(emCaixa(), -199000);
  assert.equal(funcionarios.ver(id).proximo_pagamento, '2027-02-05');
  assert.equal(funcionarios.ver(id).vales, 0);
  funcionarios.desfazerPagamento(p.id);
  assert.equal(emCaixa(), -30000);
  assert.equal(funcionarios.ver(id).vales, 30000);
  assert.equal(funcionarios.ver(id).proximo_pagamento, '2027-01-05');
  falha(() => lancamentos.excluir(um('SELECT id FROM lancamentos').id), 'vale');
});

test('diarista recebe só pelos dias anotados', () => {
  const { id } = funcionarios.salvar({ nome: 'Marcos', tipo_pagamento: 'diaria', valor: 12000 });
  falha(() => funcionarios.pagar(id, {}), 'Não tem nada para pagar');
  funcionarios.anotar(id, { tipo: 'diaria', qtd: 2.5 });
  funcionarios.anotar(id, { tipo: 'vale', valor: 40000 });
  falha(() => funcionarios.pagar(id, {}), 'passam do que ele tem');
  const diaria = funcionarios.ver(id).abertos.find((e) => e.tipo === 'diaria');
  assert.equal(funcionarios.pagar(id, { eventos: [diaria.id] }).total, 30000);
  assert.equal(funcionarios.ver(id).vales, 40000);
});

test('dias de pagamento', () => {
  assert.equal(proximaData({ tipo_pagamento: 'mensal', dia: 31 }, '2027-02-01'), '2027-02-28');
  assert.equal(proximaData({ tipo_pagamento: 'semanal', dia: 5 }, '2026-12-29'), '2027-01-01');
  assert.equal(proximaData({ tipo_pagamento: 'quinzenal', dia: 5 }, '2026-12-06'), '2026-12-20');
  assert.equal(proximaData({ tipo_pagamento: 'quinzenal', dia: 5 }, '2026-12-21'), '2027-01-05');
  assert.equal(proximaData({ tipo_pagamento: 'diaria', dia: 0 }, '2026-12-29'), null);
});

test('lembrete que se repete volta na próxima data', () => {
  const { id } = tarefas.salvar({ titulo: 'Buscar papelão', data: '2026-12-21', repetir: 'semanal' });
  assert.equal(tarefas.concluir(id).proxima, '2027-01-04');
  const { abertas, feitas } = tarefas.listar();
  assert.deepEqual([abertas.length, feitas.length], [1, 1]);
  const mensal = tarefas.salvar({ titulo: 'Contador', data: '2026-10-31', repetir: 'mensal' }).id;
  assert.equal(tarefas.concluir(mensal).proxima, '2026-12-31');
});

test('painel e calendário juntam contas, funcionários e lembretes', () => {
  lancamentos.salvar({ tipo: 'saida', descricao: 'Boleto', valor: 5000, vencimento: '2026-12-20' });
  lancamentos.salvar({ tipo: 'entrada', descricao: 'Frete', valor: 9000, vencimento: '2026-12-30', contato_id: ze });
  funcionarios.salvar({ nome: 'Ana', tipo_pagamento: 'semanal', valor: 50000, dia: 5 });
  tarefas.salvar({ titulo: 'Ligar', data: '2026-12-29' });
  tarefas.salvar({ titulo: 'Longe', data: '2027-03-01' });
  assert.deepEqual(pendencias().map((p) => [p.tipo, p.faltam]), [['pagar', -9], ['tarefa', 0], ['receber', 1], ['funcionario', 3]]);
  const p = painel();
  assert.equal(p.a_pagar.vencido, 5000);
  assert.equal(p.meses.length, 6);
  assert.deepEqual(p.meses.map((m) => m.mes).slice(-2), ['2026-11', '2026-12']);
  assert.equal(calendario('2027-01').filter((i) => i.tipo === 'funcionario').length, 5);
});

test('quem tem histórico sai da lista mas continua nos relatórios', () => {
  compra();
  assert.equal(contatos.excluir(ze).guardado, true);
  assert.equal(contatos.listar().length, 0);
  assert.equal(relatorio({ de: '2026-12-01', ate: '2026-12-31' }).clientes[0].nome, 'Oficina do Zé');
  assert.equal(materiais.excluir(papelao).guardado, false);
});

test('campos errados são recusados com aviso claro', () => {
  falha(() => lancamentos.salvar({ tipo: 'saida', descricao: 'x', valor: -5 }), 'maior que zero');
  falha(() => lancamentos.salvar({ tipo: 'saida', descricao: 'x', valor: 1.5 }), 'inválido');
  falha(() => lancamentos.salvar({ tipo: 'saida', descricao: 'x', valor: 100, vencimento: '2026-02-30' }), 'data inválida');
  falha(() => lancamentos.salvar({ tipo: 'outro', descricao: 'x', valor: 100 }), 'escolha');
  falha(() => contatos.salvar({ nome: 'oficina do ze' }), 'Já existe');
  const venda = todos("SELECT id FROM categorias WHERE tipo='entrada'")[0].id;
  falha(() => lancamentos.salvar({ tipo: 'saida', descricao: 'x', valor: 100, categoria_id: venda }), 'não combina');
});

test('arquivo para o Excel não deixa texto virar fórmula', () => {
  lancamentos.salvar({ tipo: 'saida', descricao: '=1+1', valor: 12345, pago_em: '2026-12-29' });
  const csv = exportar.dinheiro({});
  assert.match(csv, /'=1\+1/);
  assert.match(csv, /;-123,45/);
  assert.deepEqual(totais('2026-12-29', '2026-12-29'), { entrou: 0, saiu: 12345, sobrou: -12345 });
});
