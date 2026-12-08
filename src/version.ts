// Remplacé au build par la version de package.json (voir rollup.config.js).
// Hors build (tests), la valeur reste le marqueur et les URL de CDN n'ont pas de version.
export const VERSION: string = '__LECART_VERSION__';

// Dossier dist/ de cette version sur unpkg, pour que la CSS par défaut suive le JS chargé
export function cdnDistUrl(): string {
  const pinned = VERSION.indexOf('__') === 0 ? '' : `@${VERSION}`;
  return `https://unpkg.com/lecart${pinned}/dist`;
}
