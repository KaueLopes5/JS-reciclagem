// Falar com o sistema e ouvir a resposta.
import { api } from './api.js';
import { irPara } from './rota.js';
import { h, icone, recado } from './ui.js';

/** Sem o Groq, o microfone e a foto nem aparecem. */
export const mostrarVoz = (sim) => document.body.classList.toggle('sem-voz', !sim);

// ---------- Falar (voz do próprio computador) ----------

/** Só vozes instaladas no aparelho: as "online" mandariam o texto para a internet. */
const vozPt = () => speechSynthesis.getVoices().filter((v) => v.localService && /^pt/i.test(v.lang)).sort((a, b) => /br/i.test(b.lang) - /br/i.test(a.lang))[0];
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // a primeira chamada só acorda a lista
export const podeFalar = () => 'speechSynthesis' in window && !!vozPt();
export const calar = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); };

const paraFala = (texto) => texto
  .replace(/^• /gm, '').replace(/\n+/g, '. ').replace(/([.:!?,])\.\s/g, '$1 ')
  .replace(/\bkg\b/g, 'quilos').replace(/\bpor quilos\b/g, 'por quilo').replace(/R\$ 0,(\d{2})(?!\d)/g, (_, c) => `${Number(c)} centavos`)
  .replace(/(\d{2})\/(\d{2})\/\d{4}/g, (_, d, m) => `${Number(d)} de ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m - 1]}`);

export function falar(texto) {
  if (!podeFalar() || !texto) return;
  calar();
  // Lista comprida cansa de ouvir: fala o começo, o resto está escrito.
  const linhas = texto.split('\n');
  const curto = linhas.length > 7 ? [...linhas.slice(0, 6), 'O resto está na tela.'] : linhas;
  const fala = new SpeechSynthesisUtterance(paraFala(curto.join('\n')));
  fala.voice = vozPt();
  fala.lang = fala.voice.lang;
  fala.rate = 1.08;
  speechSynthesis.speak(fala);
}
addEventListener('hashchange', calar);

export const falaLigada = () => localStorage.getItem('falar') !== 'nao';
export const ligarFala = (sim) => { if (sim) localStorage.removeItem('falar'); else { localStorage.setItem('falar', 'nao'); calar(); } };
/** Quem perguntou falando recebe a resposta falada. */
export const responderFalando = (texto) => { if (falaLigada()) falar(texto); };

// ---------- Ouvir ----------

const MAXIMO = 60000;
const SILENCIO = 1700;

/** Grava até a pessoa parar de falar. Devolve { fim, parar }: fim vira o áudio, ou null se ninguém falou. */
async function gravar(aoMedir) {
  const som = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const tipo = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const gravador = new MediaRecorder(som, { mimeType: tipo, audioBitsPerSecond: 32000 });
  const pedacos = [];
  gravador.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };

  const contexto = new AudioContext();
  const medidor = contexto.createAnalyser();
  medidor.fftSize = 1024;
  contexto.createMediaStreamSource(som).connect(medidor);
  const onda = new Float32Array(medidor.fftSize);
  const comeco = Date.now();
  let ruido = null;
  let falouEm = 0;
  let altos = 0;

  let terminar;
  const fim = new Promise((ok) => { terminar = ok; });
  const relogio = setInterval(() => {
    medidor.getFloatTimeDomainData(onda);
    const volume = Math.sqrt(onda.reduce((s, x) => s + x * x, 0) / onda.length);
    // O barulho do lugar (prensa, caminhão) sobe a régua do que conta como fala.
    ruido = ruido === null ? volume : volume < ruido ? volume : ruido + (volume - ruido) * 0.01;
    const falando = volume > Math.max(0.012, ruido * 2.5);
    altos = falando ? altos + 1 : 0;
    if (altos >= 2) falouEm = Date.now();
    aoMedir(Math.min(1, volume * 9));
    const agora = Date.now();
    if ((falouEm && agora - falouEm > SILENCIO) || (!falouEm && agora - comeco > 8000) || agora - comeco > MAXIMO) parar(false);
  }, 100);

  function parar(naMao) {
    clearInterval(relogio);
    if (gravador.state === 'inactive') return;
    gravador.onstop = () => {
      for (const t of som.getTracks()) t.stop();
      contexto.close();
      // Se a pessoa apertou para parar, manda mesmo que o medidor não tenha percebido a voz.
      terminar(falouEm || (naMao && Date.now() - comeco > 700) ? new Blob(pedacos, { type: tipo.split(';')[0] }) : null);
    };
    gravador.stop();
  }
  gravador.start();
  return { fim, parar: () => parar(true) };
}

/**
 * Botão de microfone para uma barra de escrever.
 * aoOuvir recebe o texto; o som da resposta fica por conta de quem chamou.
 */
export function botaoDeVoz(entrada, aoOuvir) {
  let gravando = null;
  let ocupado = false;
  const dica = entrada.placeholder;
  const botao = h('button.microfone', { type: 'button', 'aria-label': 'Falar', title: 'Falar', onclick: async () => {
    calar();
    if (gravando) { gravando.parar(); return; }
    if (ocupado) return;
    ocupado = true;
    try {
      if (!(await api.ver('groq')).ligada) return recado('Para falar com o sistema, falta ligar o Groq.', { acao: 'Ver como ligar', aoClicar: () => irPara('ajustes/assistente') });
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { entrada.focus(); return recado('Neste aparelho, toque na caixa de escrever e use o microfone do teclado.'); }
      desenhar('ouvindo');
      gravando = await gravar((v) => botao.style.setProperty('--volume', v.toFixed(2)));
      const audio = await gravando.fim;
      gravando = null;
      if (!audio) return recado('Não ouvi nada. Aperte o microfone e fale perto dele.');
      desenhar('escrevendo');
      const { texto } = await api.criar('ouvir', audio);
      if (!texto) return recado('Não consegui entender. Tente falar mais perto do microfone.');
      aoOuvir(texto);
    } catch (e) {
      const nomes = { NotAllowedError: 'O navegador não deixou usar o microfone. Clique no cadeado ao lado do endereço e permita.', NotFoundError: 'Não achei microfone neste computador.', NotReadableError: 'O microfone está sendo usado por outro programa.' };
      recado(nomes[e.name] ?? e.message, { erro: true });
    } finally { gravando = null; ocupado = false; desenhar(''); }
    return undefined;
  } });
  function desenhar(estado) {
    botao.replaceChildren(icone(estado === 'ouvindo' ? 'parar' : 'microfone'));
    botao.classList.toggle('ouvindo', estado === 'ouvindo');
    botao.disabled = estado === 'escrevendo';
    botao.setAttribute('aria-label', estado === 'ouvindo' ? 'Parar de gravar' : 'Falar');
    entrada.placeholder = { ouvindo: 'Estou ouvindo. Pode falar.', escrevendo: 'Entendendo o que você falou…' }[estado] ?? dica;
  }
  desenhar('');
  return botao;
}
