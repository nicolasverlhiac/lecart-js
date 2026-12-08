import { addItem } from './cart';
import { openCart, updateCartBadges } from '../ui/cart-ui';
import { getConfig } from './config';
import { t } from '../i18n';

// Contenu d'origine des boutons pendant le retour visuel « ✓ Ajouté »
const feedback = new WeakMap<Element, { html: string; timer: ReturnType<typeof setTimeout> }>();

// Prix lu dans data-product-price : « 29.99 » ou « 29,99 », positif ou nul
export function parsePrice(value: string): number | null {
  const price = Number(value.trim().replace(',', '.'));
  return value.trim() !== '' && Number.isFinite(price) && price >= 0 ? price : null;
}

export function setupEventListeners(): void {
  // Écouter les clics sur les boutons d'ajout au panier
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (!target || typeof target.closest !== 'function') return;

    // Trouver l'élément parent avec data-lecart-add (pour gérer les clics sur les enfants d'un bouton)
    const addButton = target.closest('[data-lecart-add]');

    if (addButton) {
      event.preventDefault();

      // Extraire les données du produit depuis les attributs data-*
      const stripePriceId = addButton.getAttribute('data-stripe-price-id');
      const name = addButton.getAttribute('data-product-name');
      const priceAttr = addButton.getAttribute('data-product-price');
      const image = addButton.getAttribute('data-product-image') || undefined;
      const variant = addButton.getAttribute('data-product-variant') || undefined;

      // Vérifier les données requises
      if (!stripePriceId || !name || !priceAttr) {
        console.error('LeCart: Missing required product attributes');
        return;
      }

      const price = parsePrice(priceAttr);
      if (price === null) {
        console.error(`LeCart: Invalid data-product-price "${priceAttr}" (expected a number such as 29.99)`);
        return;
      }

      // Ajouter l'article au panier
      addItem({
        stripePriceId,
        name,
        price,
        image,
        variant
      });

      // Mettre à jour les bulles de quantité
      updateCartBadges();

      // Ouvrir le panier automatiquement si l'option est activée
      const config = getConfig();
      if (config.openCartOnAdd) {
        openCart();
      }

      if (config.showAddedFeedback !== false) {
        showAddedToCartFeedback(addButton);
      }
    }

    // Gérer les boutons d'ouverture du panier
    const openCartButton = target.closest('[data-lecart-open]');
    if (openCartButton) {
      event.preventDefault();
      openCart();
    }
  });
}

// Retour visuel sur le bouton : son contenu d'origine (icônes comprises) est rendu après une seconde,
// y compris après plusieurs clics rapprochés
function showAddedToCartFeedback(button: Element): void {
  const previous = feedback.get(button);
  if (previous) clearTimeout(previous.timer);
  const html = previous ? previous.html : button.innerHTML;

  button.textContent = t('cart.added');
  button.classList.add('lecart-added');

  const timer = setTimeout(() => {
    button.innerHTML = html;
    button.classList.remove('lecart-added');
    feedback.delete(button);
  }, 1000);
  feedback.set(button, { html, timer });
}
