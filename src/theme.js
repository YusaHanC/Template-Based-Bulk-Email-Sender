import { useEffect, useState } from 'react';

// Tema seçimi: 'light' | 'dark' | 'system'. İlk boyamadan önce index.html'deki küçük betik de aynı anahtarı okur.
const KEY = 'tp.tema';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function readChoice() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

function apply(choice) {
  const root = document.documentElement;
  const next = choice === 'dark' || (choice === 'system' && media().matches) ? 'dark' : 'light';
  if (root.dataset.theme === next) return;
  // Geçiş anında her öğenin renk animasyonu ayrı ayrı oynamasın
  root.classList.add('theme-switching');
  root.dataset.theme = next;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
}

export function useTheme() {
  const [choice, setChoice] = useState(readChoice);

  useEffect(() => {
    apply(choice);
    try {
      if (choice === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify(choice));
    } catch {
      // depolama kapalıysa sadece bu oturumda geçerli
    }
    if (choice !== 'system') return undefined;
    const mq = media();
    const onChange = () => apply('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [choice]);

  return [choice, setChoice];
}
