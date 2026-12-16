// Runs before the page is drawn, so the right colours show from the start.
(() => { let t = null; try { t = localStorage.getItem('chipka-theme'); } catch { /* private mode */ } if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; document.documentElement.dataset.theme = t; })();
