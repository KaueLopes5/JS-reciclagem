// Voz, foto e frases difíceis, com um servidor que imita o Groq. Nada daqui vai para a internet.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHAVE = 'gsk_chave_inventada_para_teste_123';
const pasta = mkdtempSync(join(tmpdir(), 'js-reciclagem-groq-'));
const recebidos = [];
let proxima = () => [200, {}];
const servidor = http.createServer(async (req, res) => {
  const partes = [];
  for await (const p of req) partes.push(p);
  const corpo = Buffer.concat(partes);
  recebidos.push({ url: req.url, tipo: req.headers['content-type'] ?? '', corpo });
  const [status, dados, cabecalhos] = req.headers.authorization !== `Bearer ${CHAVE}` ? [401, { error: { code: 'invalid_api_key' } }] : req.url.endsWith('/models') ? [200, { data: [] }] : proxima();
  res.writeHead(status, { 'Content-Type': 'application/json', ...cabecalhos }).end(JSON.stringify(dados));
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
process.env.JS_GROQ = `http://127.0.0.1:${servidor.address().port}/openai/v1`;
process.env.JS_OLLAMA = 'http://127.0.0.1:9';

const { abrir } = await import('../servidor/banco.js');
const { fixarHoje } = await import('../servidor/util.js');
const { contatos, materiais } = await import('../servidor/cadastros.js');
const { lancamentos } = await import('../servidor/financeiro.js');
const { conversar, entenderNaHora } = await import('../servidor/assistente.js');
const groq = await import('../servidor/groq.js');
const ajuda = await import('../servidor/ajuda.js');

const id = {};
before(() => {
  fixarHoje('2026-12-29');
  abrir(':memory:');
  groq.usarPasta(pasta);
  id.ze = contatos.salvar({ nome: 'Oficina do Zé', tipo: 'ambos' }).id;
  id.metais = contatos.salvar({ nome: 'Metais União', tipo: 'comprador' }).id;
  for (const nome of ['Cobre', 'Papelão', 'Alumínio (latinha)', 'Ferro / Sucata', 'Plástico PET']) id[nome] = materiais.salvar({ nome, preco_compra: 100, preco_venda: 200 }).id;
  lancamentos.salvar({ tipo: 'entrada', descricao: 'Frete', valor: 5000, pago_em: '2026-12-29' });
});
beforeEach(() => { recebidos.length = 0; });
after(() => { servidor.closeAllConnections(); servidor.close(); rmSync(pasta, { recursive: true, force: true }); });

const REGISTRO = { tipo: 'nota', lado: 'nenhum', descricao: null, valor: null, quantidade: null, unidade: 'nenhuma', preco: null, cliente: null, material: null, funcionario: null, data: null, hora: null, fica_para_depois: false, forma: 'nenhuma', telefone: null, endereco: null, repetir: 'nao' };
const RESPOSTA = { acao: 'conversar', registros: [], conta: 'nenhuma', lado: 'nenhum', ordem: 'nenhuma', de: null, ate: null, cliente: null, material: null, resposta: null };
const diz = (o) => { proxima = () => [200, { choices: [{ message: { content: JSON.stringify(o) } }] }]; };
const conversa = async (texto) => { const partes = []; for await (const p of conversar(texto)) partes.push(p); return partes.at(-1); };

test('sem chave nada sai do computador', async () => {
  assert.equal(groq.ligado(), false);
  await assert.rejects(ajuda.ouvir(Buffer.alloc(2000), 'audio/webm'), /Falta ligar o Groq/);
  assert.equal((await conversa('hoje paguei 150 de luz e depois recebi 200 do Zé')).proposta.tipo.length > 0, true);
  assert.equal(recebidos.length, 0);
});

test('a chave é conferida antes de guardar e fica fora do banco', async () => {
  await assert.rejects(groq.guardarChave('minha chave'), /não parece uma chave/);
  await assert.rejects(groq.guardarChave('gsk_uma_chave_errada_qualquer_99'), /não aceitou a chave/);
  assert.equal(existsSync(join(pasta, 'groq.json')), false);
  await groq.guardarChave(` ${CHAVE}\n`);
  assert.ok(existsSync(join(pasta, 'groq.json')));
  groq.usarPasta(pasta); // como se o programa abrisse de novo
  assert.equal(groq.ligado(), true);
});

test('áudio vai com os nomes do cadastro e volta como texto', async () => {
  proxima = () => [200, { text: ' Quanto entrou hoje na conta? ' }];
  assert.deepEqual(await ajuda.ouvir(Buffer.alloc(2000, 1), 'audio/webm;codecs=opus'), { texto: 'Quanto entrou hoje na conta?' });
  const enviado = recebidos[0].corpo.toString('utf8');
  assert.match(recebidos[0].tipo, /^multipart\/form-data/);
  assert.ok(enviado.includes('Metais União') && enviado.includes('Cobre') && enviado.includes('fala.webm'));
  for (const text of ['Legendas pela comunidade Amara.org', 'Obrigado.', ' ... ']) { proxima = () => [200, { text }]; assert.equal((await ajuda.ouvir(Buffer.alloc(2000), 'audio/webm')).texto, ''); }
  await assert.rejects(ajuda.ouvir(Buffer.alloc(2000), 'text/html'), /tipo de áudio/);
});

test('foto de tabela casa os materiais, converte tonelada e não inventa preço', async () => {
  const linha = (material, preco, unidade = 'nao_diz') => ({ material, preco, unidade });
  diz({ tem_precos: true, de_quem: 'METAIS UNIÃO', linhas: [linha('COBRE MEL', 48.5), linha('COBRE', 47), linha('LATINHA', 8.4), linha('FERRO', 1300, 'tonelada'), linha('PET', null), linha('ALUMÍNIO PERFIL', 11.2)] });
  const r = await ajuda.lerFoto(Buffer.from('foto'), 'image/jpeg');
  assert.equal(r.contato_id, id.metais);
  assert.equal(r.operacao, 'venda');
  assert.deepEqual(r.itens.map((i) => [i.material, i.material_id, i.preco]), [
    ['Cobre mel', null, 4850], ['Cobre', id.Cobre, 4700], ['Alumínio (latinha)', id['Alumínio (latinha)'], 840], ['Ferro / Sucata', id['Ferro / Sucata'], 130], ['Plástico PET', id['Plástico PET'], null], ['Alumínio perfil', null, 1120]]);
  const pedido = JSON.parse(recebidos[0].corpo);
  assert.equal(pedido.model, groq.MODELOS.foto);
  assert.ok(pedido.messages[0].content[1].image_url.url.startsWith('data:image/jpeg;base64,'));
  diz({ tem_precos: false, de_quem: null, linhas: [linha('x', 1)] });
  assert.deepEqual((await ajuda.lerFoto(Buffer.from('foto'), 'image/png')).itens, []);
});

test('frase com vários assuntos vira várias propostas', async () => {
  diz({ ...RESPOSTA, acao: 'registrar', registros: [
    { ...REGISTRO, tipo: 'lancamento', lado: 'saida', descricao: 'Luz', valor: 150 },
    { ...REGISTRO, tipo: 'preco', lado: 'venda', cliente: 'Metais União', material: 'Cobre', preco: 48.5 },
    { ...REGISTRO, tipo: 'preco', lado: 'venda', cliente: 'Metais União', material: 'Papelão', preco: 0.95 },
    { ...REGISTRO, tipo: 'tarefa', descricao: 'carga no Zé', data: '2026-12-30', hora: '08:00', cliente: 'Oficina do Zé' }] });
  const frase = 'a luz deu 150 e já acertei, pra Metais União agora o cobre sai 48 e 50 e o papelão 95 centavos, e lá no Zé vai ter carga amanhã às 8';
  assert.equal(entenderNaHora(frase), null, 'a barra de cima manda para a tela do assistente');
  const { proposta } = await conversa(frase);
  assert.equal(proposta.tipo, 'varios');
  const [luz, preco, carga] = proposta.dados.itens;
  assert.equal(proposta.dados.itens.length, 3, 'os dois preços do mesmo cliente ficam juntos');
  assert.deepEqual([luz.dados.tipo, luz.dados.valor], ['saida', 15000]);
  assert.deepEqual([preco.dados.contato_id, preco.dados.operacao, ...preco.dados.itens.map((i) => i.preco)], [id.metais, 'venda', 4850, 95]);
  assert.deepEqual([carga.dados.titulo, carga.dados.data, carga.dados.hora, carga.dados.contato_id], ['Carga no Zé', '2026-12-30', '08:00', id.ze]);
  assert.deepEqual(proposta.dados.itens.flatMap((i) => i.falta), []);
});

test('pergunta difícil é respondida com a conta do sistema, não com número da IA', async () => {
  diz({ ...RESPOSTA, acao: 'consultar', conta: 'dinheiro', lado: 'entrada', de: '2026-12-29', ate: '2026-12-29', resposta: 'Entrou R$ 999,00' });
  const r = await conversa('me fala uma coisa, como é que foi o movimento de grana que pingou por aqui no dia');
  assert.match(r.texto, /R\$ 50,00/);
  diz({ ...RESPOSTA, resposta: 'Você faturou R$ 7.777,00 este ano.' });
  assert.doesNotMatch((await conversa('me conta uma curiosidade sobre a firma')).texto, /7\.777/);
  diz({ ...RESPOSTA, resposta: 'Pode deixar, estou por aqui.' });
  assert.equal((await conversa('valeu demais, parceiro')).texto, 'Pode deixar, estou por aqui.');
});

test('sem internet ou no limite, vale o que o sistema já entende', async () => {
  proxima = () => [429, { error: { code: 'rate_limit_exceeded' } }, { 'retry-after': '40' }];
  await assert.rejects(ajuda.lerFoto(Buffer.from('foto'), 'image/jpeg'), /limite grátis do Groq por agora. Tente de novo em 40 segundos/);
  assert.ok((await conversa('hoje de manhã eu passei lá e paguei 150 reais de luz e depois fui embora para casa descansar')).proposta);
  proxima = () => [404, { error: { code: 'model_not_found' } }];
  await assert.rejects(ajuda.lerFoto(Buffer.from('foto'), 'image/jpeg'), /não tem mais o modelo/);
});

test('desligar apaga a chave', () => {
  groq.esquecerChave();
  assert.equal(existsSync(join(pasta, 'groq.json')), false);
  assert.equal(groq.ligado(), false);
});
