// Para quem esqueceu a senha. Só funciona no computador onde o sistema está instalado.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { abrir, fechar } from '../servidor/banco.js';
import { trocarSenha, usuario } from '../servidor/seguranca.js';

const dados = process.env.JS_DADOS ?? join(process.env.LOCALAPPDATA ?? homedir(), 'JS Reciclagem', 'dados');
const arquivo = join(dados, 'js-reciclagem.db');
if (!existsSync(arquivo)) {
  console.log('O sistema ainda não foi usado neste computador. Abra o JS Reciclagem e crie a senha por lá.');
} else {
  abrir(arquivo);
  if (!usuario()) console.log('Ainda não tem senha. Abra o JS Reciclagem e crie por lá.');
  else {
    const perguntar = createInterface({ input: process.stdin, output: process.stdout });
    const nova = (await perguntar.question(`Nova senha para ${usuario().nome}: `)).trim();
    perguntar.close();
    try {
      trocarSenha(nova);
      console.log('Senha trocada. Já pode entrar no JS Reciclagem com ela.');
    } catch (e) { console.log(e.message); }
  }
  fechar();
}
