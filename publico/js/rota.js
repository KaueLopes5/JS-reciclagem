// Troca de tela pelo endereço (#/dinheiro/pagar).
let desenhar = async () => {};
export const usarDesenho = (fn) => { desenhar = fn; };
export const recarregar = () => desenhar(true);
export const irPara = (caminho) => { if (location.hash === `#/${caminho}`) recarregar(); else location.hash = `#/${caminho}`; };
