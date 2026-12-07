/**
 * Chargement à la demande de scripts et de feuilles de style tiers.
 * Chaque URL n'est chargée qu'une fois, les appels suivants réutilisent la même promesse.
 */

const pending: Record<string, Promise<void>> = {};

export function loadScript(url: string): Promise<void> {
  if (!pending[url]) {
    pending[url] = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        delete pending[url];
        script.remove();
        reject(new Error(`LeCart: failed to load ${url}`));
      };
      document.head.appendChild(script);
    });
  }
  return pending[url];
}

export function loadStylesheet(url: string): void {
  if (document.querySelector(`link[rel="stylesheet"][href="${url}"]`)) return;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  document.head.appendChild(link);
}
