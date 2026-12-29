// Conversa com o servidor que roda neste mesmo computador.
let aoSair = () => {};
export const quandoSair = (fn) => { aoSair = fn; };

async function chamar(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(`/api/${caminho}`, {
      method: metodo, headers: { 'X-JS': '1' },
      body: corpo === undefined ? undefined : corpo instanceof Blob ? corpo : JSON.stringify(corpo),
    });
  } catch {
    throw new Error('O sistema está fechado. Abra o JS Reciclagem pelo ícone da área de trabalho e tente de novo.');
  }
  if (!r.ok) {
    const { erro } = await r.json().catch(() => ({}));
    if (r.status === 401 && caminho !== 'entrar') aoSair();
    throw new Error(erro ?? 'Algo deu errado. Tente de novo.');
  }
  return r;
}
const json = async (...a) => (await chamar(...a)).json();
const busca = (p) => { const s = new URLSearchParams(Object.entries(p ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== '')).toString(); return s ? `?${s}` : ''; };

export const api = {
  ver: (caminho, p) => json('GET', caminho + busca(p)),
  criar: (caminho, corpo = {}, p) => json('POST', caminho + busca(p), corpo),
  mudar: (caminho, corpo) => json('PUT', caminho, corpo),
  apagar: (caminho) => json('DELETE', caminho),
  salvar: (caminho, corpo, id) => (id ? json('PUT', `${caminho}/${id}`, corpo) : json('POST', caminho, corpo)),
  link: (caminho, p) => `/api/${caminho}${busca(p)}`,
  /** Resposta que chega aos poucos, uma linha de JSON por vez. */
  async *aosPoucos(caminho, corpo) {
    const leitor = (await chamar('POST', caminho, corpo)).body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = '';
    try {
      for (;;) {
        const { value, done } = await leitor.read();
        resto += value ?? '';
        const linhas = resto.split('\n');
        resto = linhas.pop();
        for (const l of linhas) {
          if (!l) continue;
          const parte = JSON.parse(l);
          if (parte.erro) throw new Error(parte.erro);
          yield parte;
        }
        if (done) return;
      }
    } finally { leitor.cancel().catch(() => {}); }
  },
};
