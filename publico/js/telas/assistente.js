import { api } from '../api.js';
import { recarregar } from '../rota.js';
import { h, icone, cabeca, botao, confirmar } from '../ui.js';
import { mostrarProposta } from '../formularios.js';

const EXEMPLOS = ['Quanto sobrou esse mês?', 'Quem me deve?', 'O que tenho para fazer essa semana?', 'Quanto pago no cobre?', 'Paguei 150 de luz', 'Escreve uma mensagem educada para cobrar um cliente'];
let esperando = null;
/** Pergunta que veio da barra de cima. */
export const perguntarDepois = (texto) => { esperando = texto; };

const quadroDeFatos = (fatos, aberto) => h('details.fatos', { open: aberto }, h('summary', {}, 'Números do sistema'), h('dl', {}, fatos.map((f) => h('div', {}, h('dt', {}, f.titulo), h('dd', {}, f.texto)))));
const fala = (papel, texto, fatos = [], aberto = false) => h(`div.fala${papel === 'user' ? '.minha' : ''}`, {}, h('p', {}, texto), fatos.length > 0 && quadroDeFatos(fatos, aberto));

export async function telaAssistente() {
  const estado = await api.ver('assistente');
  const conversa = h('div.conversa', { 'aria-live': 'polite' }, estado.historico.map((m) => fala(m.papel, m.texto, m.fatos)));
  const entrada = h('input', { placeholder: 'Pergunte ou conte o que aconteceu', 'aria-label': 'Mensagem para o assistente', autocomplete: 'off', maxlength: 1000 });
  const exemplos = h('div.exemplos', {}, EXEMPLOS.map((e) => botao(e, () => mandar(e))));
  let ocupado = false;

  async function mandar(texto) {
    if (!texto.trim() || ocupado) return;
    ocupado = true;
    entrada.value = '';
    exemplos.remove();
    const minha = fala('user', texto);
    const resposta = h('div.fala', {}, h('p.pensando', {}, 'Procurando…'));
    conversa.append(minha, resposta);
    resposta.scrollIntoView({ block: 'end' });
    const p = h('p');
    try {
      for await (const parte of api.aosPoucos('assistente', { texto })) {
        if (parte.proposta) { minha.remove(); resposta.remove(); mostrarProposta(parte.proposta); return; }
        if (parte.pensando) resposta.firstChild.textContent = 'Pensando… em computador simples pode levar meio minuto.';
        if (parte.fatos?.length) resposta.append(quadroDeFatos(parte.fatos, true));
        if (parte.texto) { if (!p.isConnected) resposta.firstChild.replaceWith(p); p.append(parte.texto); resposta.scrollIntoView({ block: 'nearest' }); }
      }
    } catch (e) { resposta.replaceChildren(h('p.aviso.erro', {}, e.message)); } finally { ocupado = false; if (!document.querySelector('dialog[open]')) entrada.focus(); }
  }

  const form = h('form.comando', { onsubmit: (e) => { e.preventDefault(); mandar(entrada.value); } }, icone('conversa'), entrada, h('button', { type: 'submit', 'aria-label': 'Enviar' }, icone('seta')));
  if (esperando) { const t = esperando; esperando = null; setTimeout(() => mandar(t)); }
  return [
    cabeca('Assistente', estado.pronto ? 'Roda neste computador. Nada do que você escreve vai para a internet.' : null, estado.historico.length > 0 && botao('Limpar conversa', async () => { if (await confirmar('Limpar a conversa?', 'Some só a conversa. O que foi registrado continua.', 'Limpar')) { await api.apagar('assistente'); recarregar(); } })),
    !estado.pronto && h('p.aviso', {}, estado.ligado ? 'Falta baixar a inteligência artificial. ' : 'A inteligência artificial está desligada. Eu ainda entendo registros e mostro os números, só não converso. ', h('a', { href: '#/ajustes/assistente' }, 'Ver como ligar')),
    conversa, !estado.historico.length && exemplos, form,
    h('p.suave.menor', {}, estado.pronto ? 'Valores e contas saem direto do sistema. Na conversa livre a IA pode errar: confira em "Números do sistema".' : null),
  ];
}
