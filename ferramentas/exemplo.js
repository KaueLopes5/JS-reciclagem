// Abre o sistema com uma empresa inventada, para testar e mostrar sem mexer nos dados de verdade.
// Uso: npm run exemplo   (senha: exemplo)
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const pasta = process.env.JS_DADOS ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dados-exemplo');
process.env.JS_DADOS = pasta;
process.env.JS_COPIAS = join(pasta, 'copias');
process.env.JS_PORTA ??= '4781';
rmSync(pasta, { recursive: true, force: true });

const { abrir, fechar, todos, gravarConfig } = await import('../servidor/banco.js');
const { hoje, somarDias, somarMeses, inicioDoMes, diaDaSemana } = await import('../servidor/util.js');
const { criarUsuario } = await import('../servidor/seguranca.js');
const { contatos, materiais, precos } = await import('../servidor/cadastros.js');
const { negocios } = await import('../servidor/negocios.js');
const { lancamentos, fixas } = await import('../servidor/financeiro.js');
const { funcionarios } = await import('../servidor/funcionarios.js');
const { tarefas, notas } = await import('../servidor/agenda.js');

// Sorteio sempre igual, para a demonstração não mudar de uma vez para outra.
let semente = 7;
const sorte = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
const entre = (a, b) => a + sorte() * (b - a);
const um = (lista) => lista[Math.floor(sorte() * lista.length)];

abrir(join(pasta, 'js-reciclagem.db'));
criarUsuario('Jonathan', 'exemplo');
gravarConfig('empresa', 'JS Reciclagem');
gravarConfig('telefone', '(11) 90000-0000');
gravarConfig('saldo_inicial', 850000);

const mat = Object.fromEntries([['Papelão', 60, 95], ['Papel branco', 90, 140], ['Plástico PET', 220, 330], ['Alumínio (latinha)', 650, 820], ['Cobre', 3800, 4600], ['Ferro / Sucata', 80, 125], ['Bateria', 350, 480], ['Vidro', 15, 0]]
  .map(([nome, preco_compra, preco_venda]) => [nome, materiais.salvar({ nome, preco_compra, preco_venda }).id]));
const cli = Object.fromEntries([['Mercado Bom Preço', 'fornecedor', 'Centro', 'Buscar toda segunda, portão dos fundos'], ['Oficina do Zé', 'ambos', 'Vila Nova', ''], ['Restaurante Sabor', 'fornecedor', 'Jardim América', 'Só papelão e latinha'], ['Condomínio Primavera', 'fornecedor', 'Rua das Flores, 100', ''], ['Gráfica Rápida', 'fornecedor', 'Centro', 'Muito papel branco'], ['Metais União', 'comprador', 'Distrito Industrial', 'Paga em 7 dias'], ['Aparas Paulista', 'comprador', 'Guarulhos', '']]
  .map(([nome, tipo, endereco, obs], i) => [nome, contatos.salvar({ nome, tipo, endereco, obs, telefone: `(11) 90000-000${i + 1}` }).id]));
for (const [c, m, operacao, preco] of [['Mercado Bom Preço', 'Papelão', 'compra', 70], ['Mercado Bom Preço', 'Alumínio (latinha)', 'compra', 700], ['Oficina do Zé', 'Ferro / Sucata', 'compra', 95], ['Oficina do Zé', 'Cobre', 'compra', 4000], ['Gráfica Rápida', 'Papel branco', 'compra', 110], ['Metais União', 'Cobre', 'venda', 4750]]) precos.combinar({ contato_id: cli[c], material_id: mat[m], operacao, preco });

const compras = [['Mercado Bom Preço', [['Papelão', 180, 420], ['Alumínio (latinha)', 8, 30]]], ['Oficina do Zé', [['Ferro / Sucata', 250, 700], ['Cobre', 2, 9]]], ['Restaurante Sabor', [['Papelão', 50, 130], ['Alumínio (latinha)', 5, 18]]], ['Condomínio Primavera', [['Plástico PET', 25, 80], ['Papelão', 60, 160]]], ['Gráfica Rápida', [['Papel branco', 120, 300]]]];
const cat = Object.fromEntries(todos('SELECT chave, id FROM categorias WHERE chave IS NOT NULL').map((c) => [c.chave, c.id]));
const h = hoje();
const inicio = somarMeses(inicioDoMes(h), -5);
const guardado = Object.fromEntries(Object.keys(mat).map((m) => [m, 0]));

for (let dia = inicio; dia <= h; dia = somarDias(dia, 1)) {
  if (diaDaSemana(dia) === 0) continue;
  if (sorte() < 0.72) {
    const [cliente, lista] = um(compras);
    const itens = lista.filter((_, i) => i === 0 || sorte() < 0.7).map(([m, a, b]) => ({ m, material_id: mat[m], qtd: Math.round(entre(a, b) * 10) / 10, preco: precos.valer(cli[cliente], mat[m], 'compra').preco }));
    for (const i of itens) guardado[i.m] += i.qtd;
    negocios.salvar({ tipo: 'compra', data: dia, contato_id: cli[cliente], itens, situacao: 'pago', forma: um(['dinheiro', 'pix', 'pix']) });
  }
  if (diaDaSemana(dia) === 5) {
    for (const [cliente, quais] of [['Metais União', ['Cobre', 'Ferro / Sucata', 'Alumínio (latinha)']], ['Aparas Paulista', ['Papelão', 'Papel branco', 'Plástico PET']]]) {
      const itens = quais.filter((m) => guardado[m] > 5).map((m) => { const qtd = Math.round(guardado[m] * entre(0.8, 0.98) * 10) / 10; guardado[m] -= qtd; return { material_id: mat[m], qtd, preco: precos.valer(cli[cliente], mat[m], 'venda').preco }; });
      if (itens.length) negocios.salvar({ tipo: 'venda', data: dia, contato_id: cli[cliente], itens, situacao: dia > somarDias(h, -6) ? 'depois' : 'pago', vencimento: somarDias(dia, 7), forma: 'transferencia' });
    }
    lancamentos.salvar({ tipo: 'saida', descricao: 'Diesel do caminhão', valor: Math.round(entre(180, 290)) * 100, pago_em: dia, forma: 'cartao', categoria_id: cat.combustivel });
    if (sorte() < 0.6) lancamentos.salvar({ tipo: 'entrada', descricao: 'Frete e coleta', valor: Math.round(entre(300, 700)) * 100, pago_em: dia, forma: 'pix' });
  }
}
for (const [descricao, valor, dia, chave] of [['Aluguel do depósito', 180000, 10, 'aluguel'], ['Luz', 32000, 15, 'luz'], ['Internet', 9990, 20, 'internet']]) fixas.salvar({ descricao, valor, primeiro: `${inicio.slice(0, 8)}${dia}`, categoria_id: cat[chave] });
for (const l of lancamentos.listar({ situacao: 'aberto', tipo: 'saida', ate: somarDias(h, -3) })) lancamentos.pagar(l.id, { data: l.vencimento, forma: 'boleto' });
lancamentos.salvar({ tipo: 'saida', descricao: 'Conserto da prensa', valor: 48000, vencimento: somarDias(h, -2), categoria_id: cat.ferramentas });
lancamentos.salvar({ tipo: 'entrada', descricao: 'Frete da mudança', valor: 20000, vencimento: somarDias(h, 1), contato_id: cli['Oficina do Zé'] });

const carlos = funcionarios.salvar({ nome: 'Carlos Silva', funcao: 'Motorista', tipo_pagamento: 'semanal', valor: 55000, dia: diaDaSemana(somarDias(h, 2)), telefone: '(11) 90000-0011', pix: 'carlos@exemplo.com' }).id;
const marcos = funcionarios.salvar({ nome: 'Marcos Lima', funcao: 'Separador', tipo_pagamento: 'diaria', valor: 12000 }).id;
funcionarios.anotar(carlos, { tipo: 'vale', valor: 10000, data: somarDias(h, -1), obs: 'remédio' });
funcionarios.anotar(marcos, { tipo: 'diaria', qtd: 3, data: somarDias(h, -1) });

tarefas.salvar({ titulo: 'Ligar para o contador', data: h, hora: '14:00' });
tarefas.salvar({ titulo: 'Buscar papelão no Mercado Bom Preço', data: somarDias(h, ((1 - diaDaSemana(h) + 6) % 7) + 1), hora: '08:00', repetir: 'semanal' });
tarefas.salvar({ titulo: 'Renovar o seguro do caminhão', data: somarDias(h, 12), importante: true });
notas.salvar({ texto: 'Medida da lona do caminhão: 6 x 4 metros', fixada: true });
notas.salvar({ texto: 'O Zé avisou que em janeiro troca de galpão. Ver novo endereço.' });
notas.salvar({ texto: 'Ideia: colocar caçamba no condomínio e buscar a cada 15 dias.' });
fechar();

console.log('Empresa de exemplo pronta. Senha: exemplo');
await import('../servidor/index.js');
