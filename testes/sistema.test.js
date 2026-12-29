// Liga o servidor de verdade em uma pasta temporária e usa como a tela usa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORTA = 4791;
const BASE = `http://127.0.0.1:${PORTA}`;
const pasta = mkdtempSync(join(tmpdir(), 'js-reciclagem-teste-'));
let processo;
let cookie = '';

const pedir = async (metodo, caminho, corpo, cabecalhos = {}) => {
  const r = await fetch(`${BASE}/api/${caminho}`, { method: metodo, headers: { 'X-JS': '1', cookie, ...cabecalhos }, body: corpo === undefined ? undefined : Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo) });
  if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
  const tipo = r.headers.get('content-type') ?? '';
  return { status: r.status, dados: tipo.includes('ndjson') ? (await r.text()).trim().split('\n').map((l) => JSON.parse(l)) : tipo.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
};

before(async () => {
  processo = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(dirname(fileURLToPath(import.meta.url)), '../servidor/index.js')], {
    env: { ...process.env, JS_PORTA: PORTA, JS_DADOS: pasta, JS_COPIAS: join(pasta, 'copias'), JS_OLLAMA: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((ok, erro) => { processo.stdout.once('data', ok); processo.once('exit', () => erro(new Error('o servidor não ligou'))); });
});
after(async () => {
  processo.removeAllListeners('exit');
  const fim = new Promise((r) => processo.once('exit', r));
  processo.kill();
  await fim;
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('sem senha não entra em nada', async () => {
  assert.equal((await pedir('GET', 'painel')).status, 401);
  assert.equal((await pedir('GET', 'estado')).dados.configurado, false);
  assert.equal((await pedir('POST', 'configurar', { nome: 'Teste', empresa: 'JS Reciclagem', senha: '12' })).status, 400);
  assert.equal((await pedir('POST', 'configurar', { nome: 'Teste', empresa: 'JS Reciclagem', senha: 'reciclar', materiais_comuns: true, saldo_inicial: 50000 })).status, 200);
  assert.equal((await pedir('POST', 'configurar', { nome: 'Outro', empresa: 'X', senha: 'invasor' })).status, 409);
  const p = await pedir('GET', 'painel');
  assert.equal(p.dados.caixa, 50000);
  assert.ok((await pedir('GET', 'materiais')).dados.length >= 10);
});

test('pedido vindo de outro site é recusado', async () => {
  assert.equal((await pedir('POST', 'tarefas', { titulo: 'x' }, { Origin: 'http://malvado.com' })).status, 403);
  assert.equal((await pedir('POST', 'tarefas', { titulo: 'x' }, { 'X-JS': '' })).status, 403);
  const status = await new Promise((ok) => http.get({ port: PORTA, host: '127.0.0.1', path: '/api/estado', headers: { Host: 'malvado.com' } }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(status, 403);
  const fora = await new Promise((ok) => http.get({ port: PORTA, host: '127.0.0.1', path: '/..%2fpackage.json' }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(fora, 404);
});

test('o assistente propõe, e sem IA ainda responde com os números', async () => {
  const proposta = await pedir('POST', 'assistente', { texto: 'paguei 150 de luz' });
  assert.equal(proposta.dados[0].proposta.tipo, 'lancamento');
  assert.equal((await pedir('GET', 'lancamentos')).dados.length, 0, 'não pode gravar sem confirmar');
  const resposta = await pedir('POST', 'assistente', { texto: 'quanto tenho em caixa?' });
  assert.equal(resposta.dados[0].texto, 'Tem R$ 500,00 em caixa agora.');
  const conversa = await pedir('POST', 'assistente', { texto: 'bom dia, tudo bem?' });
  assert.ok(conversa.dados[0].fatos.length);
  assert.ok(conversa.dados[1].texto);
  assert.equal((await pedir('GET', 'assistente')).dados.historico.length, 4);
});

test('conta que já existe é oferecida para dar baixa', async () => {
  await pedir('POST', 'lancamentos', { tipo: 'saida', descricao: 'Luz', valor: 15000, vencimento: new Date().toLocaleDateString('sv'), categoria_id: (await pedir('GET', 'categorias')).dados.find((c) => c.chave === 'luz').id });
  const { dados } = await pedir('POST', 'assistente/entender', { texto: 'paguei 162,30 de luz' });
  assert.equal(dados.proposta.dados.em_aberto.length, 1);
});

test('cópia de segurança guarda e devolve tudo', async () => {
  const copia = (await pedir('GET', 'copias/baixar')).dados;
  assert.equal(copia.subarray(0, 15).toString(), 'SQLite format 3');
  await pedir('POST', 'notas', { texto: 'depois da cópia' });
  assert.equal((await pedir('POST', 'copias/enviar', Buffer.from('isso não é uma cópia'))).status, 400);
  assert.equal((await pedir('GET', 'notas')).dados.length, 1);
  assert.equal((await pedir('POST', 'copias/enviar', copia)).status, 200);
  assert.equal((await pedir('GET', 'notas')).dados.length, 0);
  assert.ok(readdirSync(join(pasta, 'copias')).some((n) => n.includes('-antes')));
});

test('senha errada muitas vezes faz esperar', async () => {
  const guardado = cookie;
  await pedir('POST', 'sair');
  assert.equal((await pedir('GET', 'painel')).status, 401);
  cookie = guardado;
  assert.equal((await pedir('GET', 'painel')).status, 401, 'a sessão antiga não pode continuar valendo');
  assert.equal((await pedir('POST', 'entrar', { senha: 'reciclar' })).status, 200);
  for (let i = 0; i < 5; i++) assert.equal((await pedir('POST', 'entrar', { senha: `x${i}` })).status, 401);
  assert.equal((await pedir('POST', 'entrar', { senha: 'reciclar' })).status, 429);
});
