// Ligação com o Groq (opcional): entende áudio, lê foto e ajuda nas frases mais difíceis.
// Só funciona se o dono colocar uma chave. Sem ela, nada sai deste computador.
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { lerConfig } from './banco.js';
import { Aviso } from './util.js';

const ENDERECO = process.env.JS_GROQ ?? 'https://api.groq.com/openai/v1';
export const MODELOS = { texto: 'openai/gpt-oss-120b', foto: 'qwen/qwen3.8-27b', voz: 'whisper-large-v3' };
const modelo = (qual) => process.env[`JS_GROQ_${qual.toUpperCase()}`] ?? (lerConfig(`groq_${qual}`, '') || MODELOS[qual]);
export const modelos = () => Object.fromEntries(Object.keys(MODELOS).map((q) => [q, modelo(q)]));

// ---------- Chave ----------
// Fica em um arquivo separado do banco, para não ir junto nas cópias de segurança.

let arquivo = null;
let chave = '';
export function usarPasta(pasta) {
  arquivo = join(pasta, 'groq.json');
  try { chave = existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, 'utf8')).chave ?? '' : ''; } catch { chave = ''; }
}
export const ligado = () => !!chave;

export async function guardarChave(nova) {
  const limpa = String(nova ?? '').trim();
  if (!/^[\w-]{20,200}$/.test(limpa)) throw new Aviso('Isso não parece uma chave do Groq. Ela começa com gsk_ e não tem espaço.');
  await pedir('/models', null, { comChave: limpa, tempo: 15000 });
  writeFileSync(arquivo, JSON.stringify({ chave: limpa }), { mode: 0o600 });
  chave = limpa;
  return { ligada: true };
}
export function esquecerChave() {
  rmSync(arquivo, { force: true });
  chave = '';
  return { ligada: false };
}

// ---------- Pedidos ----------

const espera = (segundos) => (!segundos ? 'daqui a pouco' : segundos < 90 ? `em ${Math.ceil(segundos)} segundos` : segundos < 5400 ? `em ${Math.ceil(segundos / 60)} minutos` : `em ${Math.ceil(segundos / 3600)} horas`);

async function pedir(caminho, corpo, { sinal, comChave = chave, tempo = 60000 } = {}) {
  if (!comChave) throw new Aviso('Falta ligar o Groq em Configurações, Assistente.', 409);
  const formulario = corpo instanceof FormData;
  let r;
  try {
    r = await fetch(ENDERECO + caminho, {
      method: corpo ? 'POST' : 'GET', signal: AbortSignal.any([sinal, AbortSignal.timeout(tempo)].filter(Boolean)),
      headers: { Authorization: `Bearer ${comChave}`, ...(corpo && !formulario ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? (formulario ? corpo : JSON.stringify(corpo)) : undefined,
    });
    if (r.ok) return await r.json();
  } catch (e) {
    if (sinal?.aborted) throw e;
    throw new Aviso('Não consegui falar com o Groq. Confira a internet e tente de novo.', 502);
  }
  const erro = (await r.json().catch(() => ({})))?.error ?? {};
  if (r.status === 401) throw new Aviso('O Groq não aceitou a chave. Confira em Configurações, Assistente.', 409);
  if (r.status === 429) throw new Aviso(`Passou do limite grátis do Groq por agora. Tente de novo ${espera(Number(r.headers.get('retry-after')))}.`, 429);
  if (r.status === 413) throw new Aviso('Ficou grande demais para o Groq. Tente um áudio mais curto ou uma foto menor.', 413);
  if (/model/i.test(erro.code ?? '') || r.status === 404) throw new Aviso('O Groq não tem mais o modelo que o sistema usa. Atualize o JS Reciclagem ou troque o modelo em Configurações, Assistente.', 502);
  // A mensagem do Groq não traz a chave nem o que foi enviado.
  console.error('groq:', r.status, erro.code ?? '', String(erro.message ?? '').slice(0, 200));
  throw new Aviso('O Groq não conseguiu responder agora. Tente de novo.', 502);
}

/** Pede uma resposta em um formato fixo. */
async function responder(qual, mensagens, esquema, { sinal, tamanho = 2000 } = {}) {
  const r = await pedir('/chat/completions', {
    model: modelo(qual), messages: mensagens, temperature: 0, max_completion_tokens: tamanho, reasoning_effort: qual === 'foto' ? 'none' : 'low',
    response_format: { type: 'json_schema', json_schema: { name: 'resposta', strict: true, schema: esquema } },
  }, { sinal });
  try { return JSON.parse(String(r.choices[0].message.content).replace(/<think>[\s\S]*?<\/think>/g, '')); } catch { throw new Aviso('O Groq respondeu pela metade. Tente de novo.', 502); }
}
export const pensar = (mensagens, esquema, opcoes) => responder('texto', mensagens, esquema, opcoes);

export const olhar = (foto, tipo, instrucao, esquema, opcoes) =>
  responder('foto', [{ role: 'user', content: [{ type: 'text', text: instrucao }, { type: 'image_url', image_url: { url: `data:${tipo};base64,${foto.toString('base64')}` } }] }], esquema, { tamanho: 6000, ...opcoes });

const EXTENSAO = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3' };
// O Whisper inventa estas frases quando só tem barulho.
const FANTASMA = /^(legendas?\b.*|.*amara\.org.*|(muito )?obrigad[oa]( por assistir)?|tchau( tchau)?|e a[ií]|inscreva-se.*|\W*)[.!\s]*$/i;

/** dica: nomes de clientes e materiais, para ele escrever do jeito que está no cadastro. */
export async function ouvir(audio, tipo, dica) {
  const puro = String(tipo ?? '').split(';')[0].trim();
  if (!EXTENSAO[puro]) throw new Aviso('Não reconheci esse tipo de áudio.');
  if (audio.length < 500) return '';
  if (audio.length > 20 * 1024 * 1024) throw new Aviso('O áudio ficou grande demais. Fale em partes menores.', 413);
  const f = new FormData();
  f.append('model', modelo('voz'));
  f.append('language', 'pt');
  f.append('temperature', '0');
  f.append('response_format', 'verbose_json');
  if (dica) f.append('prompt', dica);
  f.append('file', new Blob([audio], { type: puro }), `fala.${EXTENSAO[puro]}`);
  const r = await pedir('/audio/transcriptions', f);
  const semFala = r.segments?.length && r.segments.every((s) => s.no_speech_prob > 0.7 && s.avg_logprob < -0.8);
  const texto = String(r.text ?? '').trim();
  return semFala || FANTASMA.test(texto) ? '' : texto;
}
