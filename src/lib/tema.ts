// Tema do painel (claro ou escuro), escolhido pelo usuário e guardado neste aparelho.
// O padrão é o claro, o visual de sempre. As cores do escuro ficam em styles/tema-escuro.css.
export type Tema = 'claro' | 'escuro';
const KEY = 'valorum-tema';

export function temaSalvo(): Tema {
  try { return localStorage.getItem(KEY) === 'escuro' ? 'escuro' : 'claro'; } catch { return 'claro'; }
}

export function aplicarTema(tema: Tema, root: HTMLElement = document.documentElement) {
  if (tema === 'escuro') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
}

export function salvarTema(tema: Tema) {
  try { localStorage.setItem(KEY, tema); } catch { /* sem armazenamento: vale só nesta visita */ }
  aplicarTema(tema);
}
