/**
 * Chargement à la demande de scripts et de feuilles de style tiers.
 * Chaque URL n'est chargée qu'une fois, les appels suivants réutilisent la même promesse.
 */

export interface LoadOptions {
  integrity?: string; // Empreinte SRI (sha384-...), le fichier est refusé s'il ne correspond pas
  timeoutMs?: number; // Délai maximal, au-delà le chargement est considéré comme échoué
}

const pending: Record<string, Promise<void>> = {};

export function loadScript(url: string, options: LoadOptions = {}): Promise<void> {
  if (!pending[url]) {
    pending[url] = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      if (options.integrity) {
        script.integrity = options.integrity;
        script.crossOrigin = 'anonymous';
      }

      let timer: ReturnType<typeof setTimeout> | null = null;
      let settled = false;

      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        delete pending[url];
        script.onload = null;
        script.onerror = null;
        script.remove();
        reject(new Error(message));
      };

      script.onload = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve();
      };
      script.onerror = () => fail(`LeCart: failed to load ${url}`);

      if (options.timeoutMs && options.timeoutMs > 0) {
        timer = setTimeout(() => fail(`LeCart: timed out loading ${url}`), options.timeoutMs);
      }

      document.head.appendChild(script);
    });
  }
  return pending[url];
}

export function loadStylesheet(url: string, options: LoadOptions = {}): void {
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
  if (links.some(link => link.getAttribute('href') === url)) return;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  if (options.integrity) {
    link.integrity = options.integrity;
    link.crossOrigin = 'anonymous';
  }
  document.head.appendChild(link);
}
