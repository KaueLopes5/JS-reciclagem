// Com o Ollama travado, o assistente avisa em vez de ficar pensando para sempre.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const servidor = http.createServer((req, res) => { if (req.url === '/api/tags') res.end(JSON.stringify({ models: [{ name: 'llama3.2:3b' }] })); });
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
process.env.JS_OLLAMA = `http://127.0.0.1:${servidor.address().port}`;
process.env.JS_ESPERA_IA = '300';
const { abrir } = await import('../servidor/banco.js');
const { conversar } = await import('../servidor/assistente.js');
after(() => { servidor.closeAllConnections(); servidor.close(); });

test('o computador ocupado não deixa a pessoa esperando', async () => {
  abrir(':memory:');
  const partes = [];
  for await (const p of conversar('que dicas você me dá para organizar o pátio')) partes.push(p);
  assert.match(partes.at(-1).texto, /computador está muito ocupado/);
});
