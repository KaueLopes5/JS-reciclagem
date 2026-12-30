// Foto de tabela de preços: escolhe, diminui, manda ler e abre a janela para conferir.
import { api } from './api.js';
import { irPara } from './rota.js';
import { h, icone, recado } from './ui.js';
import { abrirPrecos } from './formularios.js';

const MAIOR_LADO = 2200;

/** Diminui a foto. De quebra, tira os dados escondidos nela, como o lugar onde foi feita. */
async function preparar(arquivo) {
  let imagem;
  try { imagem = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch { throw new Error('Não consegui abrir essa foto. Mande em JPG ou PNG.'); }
  const escala = Math.min(1, MAIOR_LADO / Math.max(imagem.width, imagem.height));
  const tela = h('canvas');
  tela.width = Math.round(imagem.width * escala);
  tela.height = Math.round(imagem.height * escala);
  const pincel = tela.getContext('2d');
  pincel.fillStyle = '#fff';
  pincel.fillRect(0, 0, tela.width, tela.height);
  pincel.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  const jpg = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.88));
  return { jpg, endereco: tela.toDataURL('image/jpeg', 0.8) };
}

let lendo = false;
export async function lerFoto(arquivo) {
  if (lendo) return;
  if (!/^image\//.test(arquivo?.type ?? '')) { recado('Isso não é uma foto.', { erro: true }); return; }
  lendo = true;
  let tirarRecado = () => {};
  try {
    if (!(await api.ver('groq')).ligada) { recado('Para ler foto, falta ligar o Groq.', { acao: 'Ver como ligar', aoClicar: () => irPara('ajustes/assistente') }); return; }
    tirarRecado = recado('Lendo a foto…', { fica: true });
    const foto = await preparar(arquivo);
    const lido = await api.criar('foto', foto.jpg);
    tirarRecado();
    if (!lido.itens.length) { recado('Não achei preço de material nessa foto. Tente uma mais de perto e com luz.', { erro: true }); return; }
    await abrirPrecos(lido, [], { foto: foto.endereco });
  } catch (e) { recado(e.message, { erro: true }); } finally { lendo = false; tirarRecado(); }
}

/** Botão que abre a câmera no celular e a escolha de arquivo no computador. */
export function botaoDeFoto(texto) {
  const arquivo = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => { const [a] = arquivo.files; arquivo.value = ''; if (a) lerFoto(a); } });
  const botao = texto
    ? h('button.botao', { type: 'button', onclick: () => arquivo.click() }, icone('camera'), texto)
    : h('button.camera', { type: 'button', 'aria-label': 'Mandar foto de tabela de preços', title: 'Mandar foto de tabela de preços', onclick: () => arquivo.click() }, icone('camera'));
  return [arquivo, botao];
}

/** Colar (Ctrl+V) uma foto copiada do WhatsApp, em qualquer tela. */
addEventListener('paste', (e) => {
  const a = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
  if (!a || document.querySelector('dialog[open]') || document.querySelector('.porta') || document.body.classList.contains('sem-voz')) return;
  e.preventDefault();
  lerFoto(a);
});
