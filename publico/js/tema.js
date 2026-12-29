// Aplica o tema antes de desenhar, para a tela não piscar.
try { const t = localStorage.getItem('tema'); if (t === 'claro' || t === 'escuro') document.documentElement.dataset.tema = t; } catch { /* sem armazenamento */ }
