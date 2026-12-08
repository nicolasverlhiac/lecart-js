/**
 * Sélecteur de points relais Mondial Relay, basé sur le widget officiel « Parcel Shop Picker ».
 * Le widget dépend de jQuery et de Leaflet : tout est chargé à la première ouverture du sélecteur,
 * jamais au chargement de la page.
 */
import { MondialRelayPickupConfig, PickupPoint, PickupPointProvider, ResourceSource } from './types';
import { loadScript, loadStylesheet } from '../utils/load-resource';

export const MONDIAL_RELAY_CARRIER = 'Mondial Relay';
// Délai maximal de chargement d'un sélecteur de points relais, par défaut
export const DEFAULT_PICKUP_LOAD_TIMEOUT = 20000;

interface Resource {
  src: string;
  integrity?: string;
}

// Versions épinglées (le widget chargerait sinon la dernière version de Leaflet), avec leur empreinte SRI.
// Le widget lui-même n'a pas d'URL versionnée chez Mondial Relay : pas d'empreinte possible.
export const MONDIAL_RELAY_SCRIPTS: Record<'jquery' | 'leafletJs' | 'leafletCss' | 'widget', Resource> = {
  jquery: {
    src: 'https://code.jquery.com/jquery-3.7.1.min.js',
    integrity: 'sha384-1H217gwSVyLSIfaLxHbE7dRb3v4mYCKbpQvzx0cegeju1MVsGrX5xXxAvs/HgeFs'
  },
  leafletJs: {
    src: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    integrity: 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH'
  },
  leafletCss: {
    src: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    integrity: 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H'
  },
  widget: {
    src: 'https://widget.mondialrelay.com/parcelshop-picker/jquery.plugin.mondialrelay.parcelshoppicker.min.js'
  }
};

type ScriptKey = keyof typeof MONDIAL_RELAY_SCRIPTS;

// Une URL personnalisée n'hérite pas de l'empreinte par défaut (elle peut servir un autre fichier)
export function resolveResource(key: ScriptKey, custom?: ResourceSource): Resource {
  const fallback = MONDIAL_RELAY_SCRIPTS[key];
  if (!custom) return fallback;
  if (typeof custom === 'string') {
    return custom === fallback.src ? fallback : { src: custom };
  }
  return { src: custom.src, integrity: custom.integrity };
}

// Champs du formulaire de recherche du widget (classes sur lesquelles repose son propre code)
const CITY_INPUT = 'input.iArg0';
const POSTCODE_INPUT = 'input.Arg2';
const COUNTRY_INPUT = '.Arg1';
const CITY_SUGGESTIONS = '.PR-AutoCplCity';

let instanceCount = 0;

function clean(value: unknown): string {
  return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
}

// Convertit l'objet renvoyé par OnParcelShopSelected ; null quand le client désélectionne
export function toPickupPoint(data: any): PickupPoint | null {
  if (!data || !clean(data.ID)) return null;
  const address2 = clean(data.Adresse2);
  return {
    id: clean(data.ID),
    name: clean(data.Nom),
    address1: clean(data.Adresse1),
    ...(address2 ? { address2 } : {}),
    postalCode: clean(data.CP),
    city: clean(data.Ville),
    country: clean(data.Pays).toUpperCase(),
    carrier: MONDIAL_RELAY_CARRIER
  };
}

async function loadDependencies(scripts: Record<ScriptKey, Resource>, timeoutMs?: number): Promise<any> {
  const w = window as any;

  if (!w.jQuery) {
    // Ne pas écraser un éventuel $ déjà utilisé par la page
    const hadDollar = typeof w.$ !== 'undefined';
    await loadScript(scripts.jquery.src, { integrity: scripts.jquery.integrity, timeoutMs });
    if (hadDollar && w.jQuery && typeof w.jQuery.noConflict === 'function') {
      w.jQuery.noConflict();
    }
  }

  if (typeof w.L === 'undefined') {
    loadStylesheet(scripts.leafletCss.src, { integrity: scripts.leafletCss.integrity });
    await loadScript(scripts.leafletJs.src, { integrity: scripts.leafletJs.integrity, timeoutMs });
  }

  if (!w.jQuery || !w.jQuery.fn) {
    throw new Error('LeCart: jQuery is not available for the Mondial Relay widget');
  }

  if (!w.jQuery.fn.MR_ParcelShopPicker) {
    await loadScript(scripts.widget.src, { integrity: scripts.widget.integrity, timeoutMs });
  }

  return w.jQuery;
}

export function createMondialRelayProvider(config: MondialRelayPickupConfig): PickupPointProvider {
  const custom = config.scripts || {};
  const scripts: Record<ScriptKey, Resource> = {
    jquery: resolveResource('jquery', custom.jquery),
    leafletJs: resolveResource('leafletJs', custom.leafletJs),
    leafletCss: resolveResource('leafletCss', custom.leafletCss),
    widget: resolveResource('widget', custom.widget)
  };
  let widgetSelector: string | null = null;
  let jq: any = null;

  return {
    carrier: MONDIAL_RELAY_CARRIER,

    async mount(container, context) {
      jq = await loadDependencies(scripts, config.loadTimeout || DEFAULT_PICKUP_LOAD_TIMEOUT);

      instanceCount += 1;
      const widgetId = `lecart-mr-widget-${instanceCount}`;
      const targetId = `lecart-mr-target-${instanceCount}`;

      const widget = document.createElement('div');
      widget.id = widgetId;
      widget.className = 'lecart-mr-widget';

      // Champ exigé par le widget (option Target), il y écrit « PAYS-ID »
      const target = document.createElement('input');
      target.type = 'hidden';
      target.id = targetId;

      container.appendChild(widget);
      container.appendChild(target);
      widgetSelector = `#${widgetId}`;

      const options: Record<string, unknown> = {
        Target: `#${targetId}`,
        // Code client sur 8 caractères, complété par des espaces
        Brand: config.brand.length < 8 ? (config.brand + '        ').slice(0, 8) : config.brand,
        Country: context.country,
        AllowedCountries: context.countries.join(','),
        PostCode: context.postalCode || '',
        ColLivMod: config.deliveryMode || '24R',
        NbResults: String(config.resultsCount || 7),
        Responsive: true,
        ShowResultsOnMap: true,
        DisplayMapInfo: true,
        OnParcelShopSelected: (data: any) => context.onSelect(toPickupPoint(data)),
        // Une nouvelle recherche remplace la liste sans vider la sélection du widget :
        // si plus aucun point n'est surligné, le client doit en choisir un autre.
        // (Le chargement de résultats supplémentaires garde la liste et la sélection.)
        OnSearchSuccess: syncSelection,
        OnNoResultReturned: syncSelection
      };

      function syncSelection(): void {
        // Le widget appelle ces rappels avant de redessiner la liste
        setTimeout(() => {
          if (!widget.querySelector('.PR-Selected')) {
            context.onSelect(null);
          }
        }, 0);
      }

      jq(widgetSelector).MR_ParcelShopPicker(options);

      // Le champ Ville vient en premier et beaucoup de clients y tapent leur code postal, que
      // l'autocomplétion du widget (noms de villes seulement) ne reconnaît pas : le code est
      // déplacé dans le champ CP et la recherche lancée. Écouteur délégué, car le widget
      // construit son formulaire après l'appel ci-dessus.
      widget.addEventListener('input', (event) => {
        const city = event.target as HTMLInputElement;
        if (!city.matches || !city.matches(CITY_INPUT)) return;

        const postalCode = city.value.replace(/\s+/g, '');
        if (!/^\d{5}$/.test(postalCode)) return;

        const postalCodeInput = widget.querySelector<HTMLInputElement>(POSTCODE_INPUT);
        if (!postalCodeInput) return;

        postalCodeInput.value = postalCode;
        city.value = '';

        const suggestions = widget.querySelector<HTMLElement>(CITY_SUGGESTIONS);
        if (suggestions) {
          suggestions.innerHTML = '';
          suggestions.style.display = 'none';
        }

        const country = widget.querySelector<HTMLInputElement>(COUNTRY_INPUT)?.value || context.country;
        jq(widgetSelector).trigger('MR_DoSearch', [postalCode, country]);
      });
    },

    onVisible() {
      if (jq && widgetSelector) {
        jq(widgetSelector).trigger('MR_RebindMap');
      }
    }
  };
}
