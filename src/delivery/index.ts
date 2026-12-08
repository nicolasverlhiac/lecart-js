/**
 * État de la livraison : mode choisi, point relais choisi, et données transmises au checkout.
 * Tout est inactif tant que l'option deliveryMethods n'est pas renseignée.
 */
import { DeliveryMethod, PickupPoint } from './types';
import { MONDIAL_RELAY_CARRIER, DEFAULT_PICKUP_LOAD_TIMEOUT } from './mondial-relay';

const STORAGE_KEY = 'lecart-delivery';
const DEFAULT_PICKUP_COUNTRIES = ['FR'];
// Limites des metadata Stripe : 500 caractères par valeur
const METADATA_VALUE_MAX = 500;

interface StoredDelivery {
  methodId: string | null;
  pickupPoints: Record<string, PickupPoint>;
  expiry: number;
}

let methods: DeliveryMethod[] = [];
let selectedMethodId: string | null = null;
let pickupPoints: Record<string, PickupPoint> = {};
// Repli choisi quand le sélecteur n'a pas pu se charger (libellé traduit), gardé en mémoire seulement
let fallbackLabels: Record<string, string> = {};
let lifetimeHours = 24;

export interface DeliverySettings {
  deliveryMethods?: DeliveryMethod[];
  cartLifetime?: number;
}

export function initDelivery(settings: DeliverySettings): void {
  methods = [];
  selectedMethodId = null;
  pickupPoints = {};
  fallbackLabels = {};
  lifetimeHours = settings.cartLifetime || 24;

  const configured = settings.deliveryMethods;
  if (configured === undefined || configured === null) return;
  if (!Array.isArray(configured)) {
    throw new Error('LeCart: deliveryMethods must be an array');
  }
  if (configured.length === 0) return;

  configured.forEach(validateMethod);
  const ids = configured.map(m => m.id);
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate) {
    throw new Error(`LeCart: deliveryMethods id "${duplicate}" is used more than once`);
  }
  methods = configured.slice();

  restore();
  if (!selectedMethodId) {
    selectedMethodId = methods[0].id;
  }
}

function validateMethod(method: DeliveryMethod, index: number): void {
  const where = `deliveryMethods[${index}]`;
  if (!method || typeof method !== 'object') {
    throw new Error(`LeCart: ${where} must be an object`);
  }
  if (!method.id || typeof method.id !== 'string') {
    throw new Error(`LeCart: ${where}.id is required`);
  }
  if (!method.label || typeof method.label !== 'string') {
    throw new Error(`LeCart: ${where}.label is required`);
  }
  if (typeof method.shippingRate !== 'string' || !method.shippingRate.startsWith('shr_')) {
    throw new Error(`LeCart: ${where}.shippingRate must be a Stripe shipping rate ID (shr_...)`);
  }
  const pickup = method.pickupPoint;
  if (pickup) {
    if (pickup.provider === 'mondial-relay') {
      if (!('brand' in pickup) || typeof pickup.brand !== 'string' || !pickup.brand.trim()) {
        throw new Error(`LeCart: ${where}.pickupPoint.brand (Mondial Relay customer code) is required`);
      }
    } else if (!pickup.provider || typeof pickup.provider !== 'object' || typeof pickup.provider.mount !== 'function') {
      throw new Error(`LeCart: ${where}.pickupPoint.provider must be 'mondial-relay' or an object with a mount() function`);
    }
    if (pickup.fallback !== undefined && pickup.fallback !== 'none' && pickup.fallback !== 'contact') {
      throw new Error(`LeCart: ${where}.pickupPoint.fallback must be 'none' or 'contact'`);
    }
    if (pickup.loadTimeout !== undefined && !(typeof pickup.loadTimeout === 'number' && pickup.loadTimeout > 0)) {
      throw new Error(`LeCart: ${where}.pickupPoint.loadTimeout must be a positive number of milliseconds`);
    }
  }
}

// --- Persistance (clé distincte de celle du panier) ---

function restore(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const stored = JSON.parse(raw) as StoredDelivery;
    if (!stored || (stored.expiry && stored.expiry < Date.now())) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    if (stored.methodId && findMethod(stored.methodId)) {
      selectedMethodId = stored.methodId;
    }
    Object.keys(stored.pickupPoints || {}).forEach(methodId => {
      const method = findMethod(methodId);
      const point = stored.pickupPoints[methodId];
      if (method && isValidPoint(point, method)) {
        pickupPoints[methodId] = point;
      }
    });
  } catch (error) {
    console.error('LeCart: Failed to load delivery choice from localStorage', error);
  }
}

function persist(): void {
  try {
    const data: StoredDelivery = {
      methodId: selectedMethodId,
      pickupPoints,
      expiry: Date.now() + lifetimeHours * 60 * 60 * 1000
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('LeCart: Failed to save delivery choice to localStorage', error);
  }
}

function isValidPoint(point: PickupPoint, method: DeliveryMethod): boolean {
  return !!point
    && typeof point.id === 'string' && point.id.trim() !== ''
    && typeof point.name === 'string'
    && ['address1', 'postalCode', 'city'].every(key => (point as any)[key] === undefined || typeof (point as any)[key] === 'string')
    && (point.address2 === undefined || typeof point.address2 === 'string')
    && typeof point.country === 'string'
    && getPickupCountries(method).includes(point.country.toUpperCase());
}

// --- Lecture et modification de l'état ---

function findMethod(id: string): DeliveryMethod | undefined {
  return methods.find(m => m.id === id);
}

export function isDeliveryEnabled(): boolean {
  return methods.length > 0;
}

export function getDeliveryMethods(): DeliveryMethod[] {
  return methods.slice();
}

export function getSelectedMethod(): DeliveryMethod | null {
  return (selectedMethodId && findMethod(selectedMethodId)) || null;
}

export function selectDeliveryMethod(id: string): void {
  if (!findMethod(id)) return;
  selectedMethodId = id;
  persist();
}

export function requiresPickupPoint(method: DeliveryMethod | null): boolean {
  return !!(method && method.pickupPoint);
}

export function getPickupCountries(method: DeliveryMethod): string[] {
  const countries = method.pickupPoint && method.pickupPoint.countries;
  return countries && countries.length > 0
    ? countries.map(c => c.toUpperCase())
    : DEFAULT_PICKUP_COUNTRIES.slice();
}

export function getPickupCarrier(method: DeliveryMethod): string {
  const pickup = method.pickupPoint;
  if (!pickup) return '';
  return pickup.provider === 'mondial-relay' ? MONDIAL_RELAY_CARRIER : String(pickup.provider.carrier || '');
}

export function getPickupLoadTimeout(method: DeliveryMethod): number {
  return (method.pickupPoint && method.pickupPoint.loadTimeout) || DEFAULT_PICKUP_LOAD_TIMEOUT;
}

export function allowsPickupFallback(method: DeliveryMethod | null): boolean {
  return !!(method && method.pickupPoint && method.pickupPoint.fallback === 'contact');
}

// Le client paie sans point relais, le vendeur le contactera (seulement si le mode l'autorise)
export function usePickupFallback(label: string): boolean {
  const method = getSelectedMethod();
  if (!method || !allowsPickupFallback(method)) return false;
  fallbackLabels[method.id] = label;
  return true;
}

export function isPickupFallbackActive(): boolean {
  const method = getSelectedMethod();
  return !!(method && requiresPickupPoint(method) && !pickupPoints[method.id] && fallbackLabels[method.id]);
}

// Après un paiement réussi : le mode reste, le point relais est à choisir de nouveau
export function clearPickupPoints(): void {
  pickupPoints = {};
  fallbackLabels = {};
  if (isDeliveryEnabled()) {
    persist();
  }
}

export function getPickupPoint(): PickupPoint | null {
  const method = getSelectedMethod();
  if (!method || !requiresPickupPoint(method)) return null;
  return pickupPoints[method.id] || null;
}

export function setPickupPoint(point: PickupPoint | null): void {
  const method = getSelectedMethod();
  if (!method || !requiresPickupPoint(method)) return;
  if (point && isValidPoint(point, method)) {
    pickupPoints[method.id] = { ...point, country: point.country.toUpperCase() };
    delete fallbackLabels[method.id];
  } else {
    delete pickupPoints[method.id];
  }
  persist();
}

// Le panier peut-il partir au paiement ?
export function isDeliveryReady(): boolean {
  if (!isDeliveryEnabled()) return true;
  const method = getSelectedMethod();
  if (!method) return false;
  return !requiresPickupPoint(method) || getPickupPoint() !== null || isPickupFallbackActive();
}

// --- Données envoyées au checkout ---

export interface DeliveryCheckoutData {
  shippingRate: string;
  metadata: Record<string, string>;
}

function cleanValue(value: string | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim().slice(0, METADATA_VALUE_MAX);
}

export function formatPickupAddress(point: PickupPoint): string {
  const cityLine = [point.postalCode, point.city].map(cleanValue).filter(Boolean).join(' ');
  return [point.address1, point.address2, cityLine, point.country]
    .map(cleanValue)
    .filter(Boolean)
    .join(', ');
}

export function getDeliveryCheckoutData(): DeliveryCheckoutData | null {
  const method = getSelectedMethod();
  if (!method) return null;

  const metadata: Record<string, string> = {
    delivery_method: cleanValue(method.id)
  };

  const point = getPickupPoint();
  if (point) {
    metadata.pickup_point_carrier = cleanValue(point.carrier);
    metadata.pickup_point_id = cleanValue(point.id);
    metadata.pickup_point_country = cleanValue(point.country);
    metadata.pickup_point_name = cleanValue(point.name);
    metadata.pickup_point_address = cleanValue(formatPickupAddress(point));
  } else if (isPickupFallbackActive()) {
    // Contrat avec lecart-cloud : pas d'identifiant, statut « à confirmer » et libellé traduit
    metadata.pickup_point_status = 'to_confirm';
    metadata.pickup_point_carrier = cleanValue(getPickupCarrier(method));
    metadata.pickup_point_name = cleanValue(fallbackLabels[method.id]);
  }

  return { shippingRate: method.shippingRate, metadata };
}

export type { DeliveryMethod, PickupPoint } from './types';
