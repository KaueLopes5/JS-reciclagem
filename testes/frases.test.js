import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, ehPergunta, acharNome } from '../servidor/interpretar.js';
import { lerNumero, lerCentavos, dinheiro, preco } from '../publico/js/numeros.js';

const ctx = {
  hoje: '2026-12-29', // terça-feira
  contatos: [{ id: 1, nome: 'Mercado Bom Preço' }, { id: 2, nome: 'Oficina do Zé' }, { id: 3, nome: 'Gráfica Rápida' }],
  materiais: [{ id: 1, nome: 'Papelão', unidade: 'kg' }, { id: 2, nome: 'Alumínio (latinha)', unidade: 'kg' }, { id: 3, nome: 'Cobre', unidade: 'kg' },
    { id: 4, nome: 'Plástico PET', unidade: 'kg' }, { id: 5, nome: 'Plástico duro (PEAD)', unidade: 'kg' }, { id: 6, nome: 'Ferro / Sucata', unidade: 'kg' }],
  funcionarios: [{ id: 1, nome: 'Carlos Silva' }, { id: 2, nome: 'Marcos' }],
};
const confere = (frase, tipo, dados, falta) => test(frase, () => {
  const r = interpretar(frase, ctx);
  assert.ok(r, 'não entendeu');
  assert.equal(r.tipo, tipo);
  for (const [k, v] of Object.entries(dados)) assert.deepEqual(r.dados[k], v, `${k}: ${JSON.stringify(r.dados)}`);
  if (falta) assert.deepEqual(r.falta, falta);
});

confere('paguei 150 de luz', 'lancamento', { tipo: 'saida', valor: 15000, descricao: 'Luz', categoria: 'luz', data: '2026-12-29' });
confere('gastei R$ 80,50 com gasolina ontem no pix', 'lancamento', { valor: 8050, categoria: 'combustivel', data: '2026-12-28', forma: 'pix' });
confere('recebi 1.200 do frete', 'lancamento', { tipo: 'entrada', valor: 120000 });
confere('recebi 300 reais e 50 centavos do zé', 'lancamento', { tipo: 'entrada', valor: 30050, contato_id: 2 });
confere('paguei 2 mil de aluguel dia 5', 'lancamento', { valor: 200000, data: '2026-12-05' });
confere('anota que paguei 50 de almoço', 'lancamento', { valor: 5000, descricao: 'Almoço' });
confere('comprei uma balança por 900', 'lancamento', { valor: 90000, categoria: 'ferramentas' });
confere('comprei 320 kg de papelão do Mercado Bom Preço', 'compra', { material_id: 1, qtd: 320, contato_id: 1, preco: null });
confere('comprei 4,2 quilos de cobre da oficina do zé a 40 reais o quilo', 'compra', { material_id: 3, qtd: 4.2, preco: 4000, contato_id: 2 });
confere('comprei 85 kg de latinha a 6,50 do mercado bom preço para pagar dia 10', 'compra', { material_id: 2, preco: 650, situacao: 'depois', vencimento: '2027-01-10' });
confere('vendi 2 toneladas de sucata por 3.200', 'venda', { material_id: 6, qtd: 2000, preco: 160 });
confere('vendi 500kg de plástico a 2,50', 'venda', { material_id: null, qtd: 500 }, ['material']);
confere('dei um vale de 100 pro Carlos', 'vale', { funcionario_id: 1, valor: 10000 });
confere('vale de 50 pro João', 'vale', { valor: 5000 }, ['funcionario']);
confere('Carlos faltou ontem', 'falta', { funcionario_id: 1, data: '2026-12-28' });
confere('marcos trabalhou 3 dias', 'diaria', { funcionario_id: 2, qtd: 3 });
confere('paguei o Carlos', 'pagamento', { funcionario_id: 1 });
confere('lembrar de pagar 300 de aluguel dia 10', 'conta', { tipo: 'saida', valor: 30000, vencimento: '2027-01-10' });
confere('a oficina do zé ficou devendo 200 pra sexta', 'conta', { tipo: 'entrada', valor: 20000, vencimento: '2027-01-01', contato_id: 2 });
confere('devo 500 pra Gráfica Rápida', 'conta', { tipo: 'saida', valor: 50000 }, ['vencimento']);
confere('me lembra de ligar pro Zé sexta às 14h', 'tarefa', { titulo: 'Ligar pro Zé', data: '2027-01-01', hora: '14:00' });
confere('tenho que levar o caminhão no mecânico amanhã', 'tarefa', { titulo: 'Levar o caminhão no mecânico', data: '2026-12-30' });
confere('preciso pagar o contador dia 10', 'tarefa', { titulo: 'Pagar o contador', data: '2027-01-10' });
confere('toda segunda buscar papelão no mercado', 'tarefa', { titulo: 'Buscar papelão no mercado', data: '2027-01-04', repetir: 'semanal' });
confere('anota aí: a chave do depósito tá com o vizinho', 'nota', { texto: 'A chave do depósito tá com o vizinho' });

confere('separei cem reais pro lanche da equipe ontem', 'lancamento', { tipo: 'saida', valor: 10000, data: '2026-12-28', categoria: 'alimentacao' });
confere('paguei cento e cinquenta reais de luz', 'lancamento', { valor: 15000 });
confere('gastei dois mil e trezentos reais no caminhão', 'lancamento', { valor: 230000, categoria: 'manutencao' });
confere('a oficina do zé vai mandar 200 reais semana que vem', 'conta', { tipo: 'entrada', valor: 20000, vencimento: '2027-01-04', contato_id: 2 });
confere('200 reais do lanche', 'lancamento', { valor: 20000 }, ['tipo']);
confere('gastei 50 no mercado', 'lancamento', { valor: 5000, contato_id: null });
confere('o Zé vem buscar a caçamba amanhã', 'tarefa', { data: '2026-12-30' });

test('perguntas não viram registro', () => {
  for (const p of ['quanto eu gastei esse mês?', 'quanto vale o cobre', 'quem me deve', 'o que tenho pra fazer hoje', 'paguei o aluguel?', 'bom dia']) {
    assert.equal(interpretar(p, ctx), null, p);
  }
  assert.equal(ehPergunta('devo 300 pro Zé'), false);
});

test('números do jeito brasileiro', () => {
  assert.deepEqual(['1.234,56', '0,70', '1.250', '12.5', 'R$ 3.000.000', '0.855', '1,2,3', 'abc', ''].map(lerNumero), [1234.56, 0.7, 1250, 12.5, 3000000, 0.855, null, null, null]);
  assert.equal(lerCentavos('19,99'), 1999);
  assert.equal(dinheiro(-131650), '-R$ 1.316,50');
  assert.equal(preco(45.5), 'R$ 0,455');
});

test('"um condomínio" não é o Condomínio Primavera, mas "o condomínio" é', () => {
  const lista = [{ id: 1, nome: 'Condomínio Primavera' }, { id: 2, nome: 'Oficina do Zé' }];
  assert.equal(acharNome('como convencer um condomínio a separar o lixo?', lista), null);
  assert.equal(acharNome('quanto o condomínio me vendeu?', lista)?.id, 1);
  assert.equal(acharNome('falei com uma oficina, a do Zé', lista)?.id, 2);
});
