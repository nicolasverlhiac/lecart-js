
# LeCart

[![Build Status](https://github.com/nicolasverlhiac/lecart-js/actions/workflows/build-test.yml/badge.svg)](https://github.com/nicolasverlhiac/lecart-js/actions/workflows/build-test.yml)
[![Core Coverage](https://codecov.io/gh/nicolasverlhiac/lecart-js/branch/main/graph/badge.svg?component=core)](https://app.codecov.io/gh/nicolasverlhiac/lecart-js/tree/main/?components%5B0%5D=Core%20Logic)
[![npm version](https://img.shields.io/npm/v/lecart.svg)](https://www.npmjs.com/package/lecart)
[![npm downloads](https://img.shields.io/npm/dm/lecart.svg)](https://www.npmjs.com/package/lecart)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A lightweight JavaScript library to easily add a shopping cart with Stripe integration to any HTML/CSS website.

## 🌟 Features

- **Simple Integration** - Add a cart with just HTML attributes
- **Works with Static Sites** - Perfect for HTML/CSS/JS sites, GitHub Pages, Netlify, etc.
- **Cart Persistence** - Products remain in cart between sessions
- **Stripe Checkout** - Seamless Stripe payment integration
- **Multi-language** - Built-in support for multiple languages
- **Customizable** - Themes and styles adaptable to your brand
- **Lightweight** - about 11 kB of JavaScript and 3 kB of CSS once gzipped, no runtime dependency (the Mondial Relay selector loads jQuery and Leaflet only when the customer opens it)
- **Zero Backend Setup** - Use our free managed API (or self-host if you prefer)

## 📦 Installation

### Via CDN (recommended)

Always load a versioned URL: `lecart@1` follows the 1.x releases and switches to each new one as soon as it is published, while an exact version such as `lecart@1.7.0` never changes.

```html
<!-- CSS -->
<link id="lecart-stylesheet" rel="stylesheet" href="https://unpkg.com/lecart@1/dist/lecart.css">
<!-- JavaScript -->
<script src="https://unpkg.com/lecart@1/dist/lecart.min.js"></script>
```

Or using jsDelivr:

```html
<!-- CSS -->
<link id="lecart-stylesheet" rel="stylesheet" href="https://cdn.jsdelivr.net/npm/lecart@1/dist/lecart.css">
<!-- JavaScript -->
<script src="https://cdn.jsdelivr.net/npm/lecart@1/dist/lecart.min.js"></script>
```

> **Note:** The `id="lecart-stylesheet"` attribute prevents LeCart from loading the CSS file a second time. Without it, LeCart loads the stylesheet of its own version from unpkg (or the `cssPath` option).

**In production**, pin an exact version and add an `integrity` attribute, so that a new release or a compromised CDN never changes your shop without you:

```html
<link id="lecart-stylesheet" rel="stylesheet"
  href="https://unpkg.com/lecart@1.7.0/dist/lecart.css"
  integrity="sha384-..." crossorigin="anonymous">
<script src="https://unpkg.com/lecart@1.7.0/dist/lecart.min.js"
  integrity="sha384-..." crossorigin="anonymous"></script>
```

Compute each hash from the exact file you load:

```bash
curl -s https://unpkg.com/lecart@1.7.0/dist/lecart.min.js | openssl dgst -sha384 -binary | openssl base64 -A
```

URLs without a version (`https://unpkg.com/lecart/dist/...`) follow the latest release as soon as it is published, and jsDelivr may keep serving the previous one for several hours: avoid them on a live shop.

### Via npm

```bash
npm install lecart
```

```js
// Import JavaScript (ES module, or require('lecart') in CommonJS)
import LeCart from 'lecart';
// Import CSS
import 'lecart/dist/lecart.css';

// TypeScript types are included
import type { LeCartConfig, DeliveryMethod, PickupPointProvider } from 'lecart';
```

Importing LeCart during server-side rendering (Astro, Next.js, Nuxt...) is safe: nothing runs until `LeCart.init()` is called in the browser.

## 🚀 Quick Start (Recommended - Free Cloud Service)

**No infrastructure setup required!** Get started in 3 steps:

### 1. Create your free account
Visit [app.getlecart.com](https://app.getlecart.com) and create a project to get your LeCart API key.

> **Why use the cloud service?** It's completely free (no premium tiers, no hidden restrictions) and saves you from managing your own infrastructure. Perfect for getting started quickly without the hassle of setting up AWS Lambda, managing API keys, or configuring CORS policies.

### 2. Add LeCart to your site

```html
<!-- CSS -->
<link id="lecart-stylesheet" rel="stylesheet" href="https://unpkg.com/lecart@1/dist/lecart.css">
<!-- JavaScript -->
<script src="https://unpkg.com/lecart@1/dist/lecart.min.js"></script>

<script>
  document.addEventListener('DOMContentLoaded', function() {
    LeCart.init({
      lecartApiKey: 'lecart_xxxxx',  // From your dashboard
      checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
      currency: 'USD',
      language: 'en'
    });
  });
</script>
```

### 3. Add product buttons

```html
<button
  data-lecart-add
  data-stripe-price-id="price_1234567890"
  data-product-name="Premium T-shirt"
  data-product-price="29.99"
  data-product-image="https://example.com/tshirt.jpg">
  Add to Cart
</button>

<button data-lecart-open>View Cart</button>
```

**That's it!** 🎉 No backend to manage, no AWS configuration, just add products and start selling.

---

## 🛠️ Usage

### Initialization

**Using Cloud Service (Recommended):**

```html
<script>
  document.addEventListener('DOMContentLoaded', function() {
    LeCart.init({
      lecartApiKey: 'lecart_xxxxx',  // Get this from app.getlecart.com
      checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
      currency: 'USD',
      language: 'en',
      theme: 'light',
      position: 'right'
    });
  });
</script>
```

**Using Self-Hosted Backend:**

```html
<script>
  document.addEventListener('DOMContentLoaded', function() {
    LeCart.init({
      lecartApiKey: 'your-custom-key',  // Your own API key
      checkoutEndpoint: 'https://your-domain.com/api/checkout',  // Your backend URL
      currency: 'USD',
      language: 'en',
      theme: 'light',
      position: 'right'
    });
  });
</script>
```

> See the [Self-Hosted Backend](#-self-hosted-backend-advanced) section below for setup instructions.

### Add Product Buttons

```html
<button
  data-lecart-add
  data-stripe-price-id="price_1234567890"
  data-product-name="Premium T-shirt"
  data-product-price="29.99"
  data-product-image="https://example.com/tshirt.jpg"
  data-product-variant="Size: L">
  Add to Cart
</button>
```

**Available attributes:**

| Attribute | Required | Description |
|-----------|----------|-------------|
| `data-stripe-price-id` | **Required** | Your Stripe Price ID |
| `data-product-name` | **Required** | Product name displayed in cart |
| `data-product-price` | **Required** | Product price, positive number (`"29.99"` or `"29,99"`) |
| `data-product-image` | Optional | Product image URL (`http`, `https` or relative) |
| `data-product-variant` | Optional | Product variant (e.g., "Size: L", "Color: Blue") |

Cart lines are grouped by Stripe Price ID: give each variant its own Stripe price, otherwise two variants of the same price share one line. A line holds at most 100 units, the limit of the checkout API. Product names and variants are always displayed as text, never as HTML.

### Add Cart Open Button

```html
<button data-lecart-open>View Cart</button>
```

---

## ⚙️ Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `lecartApiKey` | `string` | | **Required**. Your LeCart API key from app.getlecart.com |
| `checkoutEndpoint` | `string` | | **Required**. API endpoint URL |
| `currency` | `string` | `'EUR'` | Currency code (EUR, USD, GBP, etc.) |
| `language` | `string` | `'en'` | Language of the cart: `'en'` and `'fr'` are built in, other languages come from `translations` (see [Internationalization](#-internationalization)) |
| `detectBrowserLanguage` | `boolean` | `true` | Use the visitor's browser language when LeCart has it, otherwise `language` |
| `fallbackLanguage` | `string` | `'en'` | Language used when `language` is not available |
| `theme` | `string` | `'light'` | Theme (`'light'`, `'dark'` or `'custom'`) |
| `position` | `string` | `'right'` | Cart position (`'right'` or `'left'`) |
| `translations` | `object` | `{}` | Custom translations, merged key by key with the built-in ones |
| `cartLifetime` | `number` | `24` | Cart lifetime in hours |
| `cssPath` | `string` | stylesheet of the running version on unpkg | Stylesheet loaded by LeCart when the page has no `#lecart-stylesheet` element |
| `showCartBadge` | `boolean` | `true` | Show quantity badge on cart open buttons |
| `openCartOnAdd` | `boolean` | `true` | Automatically open cart after adding a product |
| `showAddedFeedback` | `boolean` | `true` | Show "✓ Added" (translated) on the add button for one second |
| `collectShippingAddress` | `boolean` | `false` | Collect shipping address at checkout |
| `shippingCountries` | `string[]` | `['US', 'CA', 'GB', ...]` | Allowed countries for shipping (ISO 3166-1 alpha-2) |
| `collectPhoneNumber` | `boolean` | `false` | Collect phone number at checkout |
| `shippingOptions` | `string[]` | | Stripe Shipping Rate IDs (e.g., `['shr_xxx']`) |
| `deliveryMethods` | `DeliveryMethod[]` | | Delivery methods chosen in the cart, with optional pickup point selection (see below). Takes precedence over `shippingOptions` |

**Cloud Service (Recommended):**
```js
lecartApiKey: 'lecart_xxxxx'  // From app.getlecart.com
checkoutEndpoint: 'https://api.getlecart.com/create-checkout'
```

**Self-Hosted (Advanced):**
```js
lecartApiKey: 'your-custom-key'  // Define your own
checkoutEndpoint: 'https://your-domain.com/api/checkout'
```

---

## 📫 Collecting Shipping Address and Phone Number

LeCart allows you to collect shipping addresses and/or phone numbers during Stripe checkout. This is useful for physical products that need to be shipped or services that require customer contact information.

### Basic Usage

**Enable address collection:**
```js
LeCart.init({
  lecartApiKey: 'lecart_xxxxx',
  checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
  currency: 'USD',
  language: 'en',
  collectShippingAddress: true  // Enable shipping address collection
});
```

**Enable phone number collection:**
```js
LeCart.init({
  lecartApiKey: 'lecart_xxxxx',
  checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
  currency: 'USD',
  language: 'en',
  collectPhoneNumber: true  // Enable phone number collection
});
```

**Enable both:**
```js
LeCart.init({
  lecartApiKey: 'lecart_xxxxx',
  checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
  currency: 'USD',
  language: 'en',
  collectShippingAddress: true,
  collectPhoneNumber: true
});
```

### Advanced: Custom Shipping Countries

By default, LeCart allows shipping to 24 major countries. You can customize this list:

```js
LeCart.init({
  lecartApiKey: 'lecart_xxxxx',
  checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
  currency: 'EUR',
  language: 'fr',
  collectShippingAddress: true,
  shippingCountries: ['FR', 'BE', 'CH', 'LU']  // Only these countries
});
```

**Default countries:** US, CA, GB, FR, DE, ES, IT, NL, BE, CH, AT, IE, PT, DK, SE, NO, FI, PL, CZ, AU, NZ, JP, SG, HK

**Note:** Country codes must follow the ISO 3166-1 alpha-2 standard (2-letter codes).

### Shipping Rates

Display shipping options at checkout using [Stripe Shipping Rates](https://dashboard.stripe.com/settings/shipping-rates):

```js
LeCart.init({
  lecartApiKey: 'lecart_xxxxx',
  checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
  collectShippingAddress: true,
  shippingOptions: ['shr_xxxxx', 'shr_yyyyy']  // Your Stripe Shipping Rate IDs
});
```

### Delivery Methods and Pickup Points

Stripe Checkout cannot ask the customer for a pickup point. With `deliveryMethods`, the customer chooses the delivery method in the cart and, when the method requires it, a pickup point (Mondial Relay or your own selector) before being sent to Stripe. The option is opt-in: without it, nothing changes.

```js
LeCart.init({
  lecartApiKey: 'lecart_xxxxx',
  checkoutEndpoint: 'https://api.getlecart.com/create-checkout',
  collectShippingAddress: true, // the carrier still needs the customer's address for the label
  collectPhoneNumber: true,
  deliveryMethods: [
    {
      id: 'mondial-relay',
      label: 'Point relais Mondial Relay',
      description: '3 à 5 jours ouvrés',
      price: 4.90,                       // display only, Stripe charges the rate below
      shippingRate: 'shr_xxxxx',         // Stripe Shipping Rate sent to Checkout for this method
      pickupPoint: {
        provider: 'mondial-relay',
        brand: 'XXXXXXXX',               // your Mondial Relay customer code ('BDTEST' for tests)
        countries: ['FR'],               // countries offered in the search (default ['FR'])
        deliveryMode: '24R'              // optional, ColLivMod: '24R' (default), '24L'...
      }
    },
    {
      id: 'home',
      label: 'Colissimo à domicile',
      price: 7.50,
      shippingRate: 'shr_yyyyy'
    }
  ]
});
```

| `DeliveryMethod` field | Type | Description |
|--------|------|-------------|
| `id` | `string` | **Required**. Internal identifier, sent in the Stripe metadata |
| `label` | `string` | **Required**. Label shown in the cart |
| `shippingRate` | `string` | **Required**. Stripe Shipping Rate ID (`shr_...`) |
| `description` | `string` | Delivery time or details |
| `price` | `number` | Price shown in the cart (`0` shows "Free") |
| `pickupPoint` | `object` | When set, the customer must choose a pickup point before checkout |

| `pickupPoint` field | Type | Default | Description |
|--------|------|---------|-------------|
| `provider` | `'mondial-relay'` or object | | **Required**. Built-in Mondial Relay selector, or your own (see below) |
| `brand` | `string` | | Mondial Relay customer code (**required** with `'mondial-relay'`) |
| `countries` | `string[]` | `['FR']` | Countries offered in the search |
| `deliveryMode` | `string` | `'24R'` | Mondial Relay `ColLivMod` |
| `fallback` | `'none'` or `'contact'` | `'none'` | What happens when the selector cannot be loaded (see below) |
| `loadTimeout` | `number` | `20000` | Milliseconds to wait for the selector before showing the error |
| `scripts` | `object` | | Mondial Relay only: your own URLs for `jquery`, `leafletJs`, `leafletCss` and `widget`, as a string or `{ src, integrity }` |

How it works:

- The method list is hidden when there is only one method. Checkout stays blocked until a pickup point is confirmed.
- The Mondial Relay selector is the official [Parcel Shop Picker widget](https://widget.mondialrelay.com/). jQuery 3.7.1, Leaflet 1.9.4 and the widget are loaded only when the customer opens the selector (an existing `window.jQuery` is reused). jQuery and Leaflet are checked with Subresource Integrity hashes; the widget has no versioned URL at Mondial Relay, so it cannot be. Override the URLs with `pickupPoint.scripts` to self-host them: a custom URL given as a string gets no hash, give `{ src, integrity }` to keep one. If your site uses a Content Security Policy, allow `code.jquery.com`, `unpkg.com` and `widget.mondialrelay.com` in `script-src`, `unpkg.com` in `style-src`, and the Mondial Relay and map tile hosts the widget uses.
- If the selector does not load within `loadTimeout` (blocked script, Mondial Relay outage), the customer sees an error with a **Try again** button. With `fallback: 'contact'`, a second button lets the customer pay without a pickup point: the session `metadata` then carries `pickup_point_status: 'to_confirm'`, `pickup_point_carrier` and a translated `pickup_point_name`, without `pickup_point_id`, and you contact the customer to choose the point. Each failure also fires a `lecart:pickup-point-error` event on `document`, with `{ method, carrier, message }` in `detail`, for your monitoring:

  ```js
  document.addEventListener('lecart:pickup-point-error', (event) => {
    console.warn('Pickup point selector unavailable', event.detail);
  });
  ```
- `BDTEST` is Mondial Relay's demonstration code and displays a warning in the widget: use your own customer code in production.
- The choice is saved in `localStorage` (key `lecart-delivery`) for the cart lifetime. After a successful payment the delivery method is kept but the pickup point must be chosen again.
- Only the selected method's rate is sent as `shipping_options`, and the pickup point is added to the request `metadata` as flat strings: `delivery_method`, `pickup_point_carrier`, `pickup_point_id`, `pickup_point_country`, `pickup_point_name`, `pickup_point_address` (values are cut to 500 characters, the Stripe limit).

To plug another carrier, pass an object as `provider`:

```js
pickupPoint: {
  countries: ['FR'],
  provider: {
    carrier: 'My carrier',
    mount(container, { countries, country, postalCode, language, onSelect }) {
      // Render your selector in `container`, then call
      // onSelect({ id, name, address1, address2, postalCode, city, country, carrier })
      // or onSelect(null) when the customer deselects the point.
    },
    onVisible(container) {} // optional, called each time the selector is shown again
  }
}
```

Texts are translatable under the `delivery` key of `translations` (`title`, `choosePickupPoint`, `changePickupPoint`, `pickupPointRequired`, `pickerTitle`, `confirmPickupPoint`, `loadError`, `retry`, `continueWithoutPickupPoint`, `fallbackName`, `fallbackHint`...).

A local demo is available: `npm run build && npm run demo`, then open http://localhost:8787/examples/pickup-point.html (checkout is simulated, no Stripe session is created). Add `?broken=1` to see the fallback when the widget cannot be loaded.

---

## 🎨 Styling Customization

You can customize LeCart's appearance in three ways:

### 1. CSS Variables

LeCart uses CSS variables that can be overridden:

```css
:root {
  --lecart-primary-color: #your-color;
  --lecart-accent-color: #your-accent-color;
  /* and other variables */
}
```

### 2. CSS Classes

You can override default styles by targeting LeCart classes:

```css
.lecart-checkout-btn {
  background-color: #ff6b6b;
  border-radius: 0;
}
```

### 3. Built-in Themes

LeCart offers two default themes: light and dark. `'custom'` keeps the default variables so that you can set your own colors with the CSS variables above.

```js
LeCart.init({
  // ...
  theme: 'dark' // or 'light', 'custom'
});
```

---

## 🌍 Internationalization

English (`en`) and French (`fr`) are built in. The cart language is chosen in this order: the visitor's browser language if LeCart has it (unless `detectBrowserLanguage: false`), then `language`, then `fallbackLanguage`, then English. A French shop that wants French for every visitor sets `language: 'fr'` and `detectBrowserLanguage: false`.

Custom translations are merged key by key with the built-in ones, and any missing key falls back to English. You can also add a language:

```js
LeCart.init({
  // Other options...
  language: 'es',
  translations: {
    fr: {
      cart: { title: 'Mon panier personnalisé' } // the other French texts stay
    },
    es: {
      cart: { title: 'Tu carrito', checkout: 'Pagar' } // missing keys are shown in English
    }
  }
});
```

---

## 🧰 JavaScript API

```js
// Initialize
LeCart.init(config);

// Open/close cart
LeCart.openCart();
LeCart.closeCart();

// Clear cart
LeCart.clearCart();

// Change language (the open cart is redrawn)
LeCart.setLanguage('fr');
LeCart.getLanguage(); // 'fr'

// Check payment success (call on the page Stripe redirects to)
LeCart.checkPaymentSuccess();

// Version of the loaded library
LeCart.version; // '1.7.0'
```

`checkPaymentSuccess()` clears the cart and shows the confirmation only when the `cart_id` in the URL matches the checkout started from this browser, so a shared link containing `?payment_success=true` never empties a visitor's cart.

---

## 🔧 Self-Hosted Backend (Advanced)

For developers who want full control, you can host your own checkout API.

### Requirements

- A server/serverless function (AWS Lambda, Vercel, Netlify, etc.)
- A Stripe account with a **restricted API key**

### Setup Stripe Restricted Key

1. Go to [Stripe Dashboard → API Keys](https://dashboard.stripe.com/apikeys)
2. Create a restricted key with **only** this permission:
   - `Write` access to `Checkout Sessions`
3. Use the key that starts with `rk_test_` or `rk_live_`

### Backend Example (AWS Lambda)

The browser sends a preflight `OPTIONS` request before each checkout (because of the `X-API-Key` header): answer it, and send the CORS headers on every response, errors included, otherwise the browser hides them.

```javascript
// handler.js
const stripe = require('stripe')(process.env.STRIPE_RESTRICTED_KEY);

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);

function corsHeaders(origin) {
  return allowedOrigins.includes(origin)
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
        'Vary': 'Origin'
      }
    : {};
}

function reply(statusCode, origin, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    body: JSON.stringify(body)
  };
}

exports.handler = async (event) => {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const origin = headers.origin || '';
  const method = event.requestContext?.http?.method || event.httpMethod;

  // Exact match only: no '*', no substring comparison
  if (!allowedOrigins.includes(origin)) {
    return reply(403, origin, { error: 'Origin not allowed' });
  }
  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders(origin) };
  }
  if (headers['x-api-key'] !== process.env.LECART_API_KEY) {
    return reply(401, origin, { error: 'Invalid API key' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return reply(400, origin, { error: 'Invalid JSON' });
  }
  const { items, success_url, cancel_url, metadata, shipping_address_collection, phone_number_collection, shipping_options } = body;

  // Only send the customer back to your own site
  const sameSite = (url) => {
    try { return new URL(url).origin === origin; } catch { return false; }
  };
  if (!Array.isArray(items) || items.length === 0 || !sameSite(success_url) || !sameSite(cancel_url)) {
    return reply(400, origin, { error: 'Invalid request' });
  }

  try {
    const sessionConfig = {
      line_items: items.map(item => ({
        price: String(item.stripePriceId),
        quantity: Math.min(100, Math.max(1, parseInt(item.quantity, 10) || 1))
      })),
      mode: 'payment',
      success_url,
      cancel_url,
      metadata
    };

    // Optional shipping and contact fields (check them against your own rules before trusting them)
    if (shipping_address_collection) sessionConfig.shipping_address_collection = shipping_address_collection;
    if (phone_number_collection) sessionConfig.phone_number_collection = phone_number_collection;
    if (shipping_options) sessionConfig.shipping_options = shipping_options;

    const session = await stripe.checkout.sessions.create(sessionConfig);
    return reply(200, origin, { url: session.url });
  } catch (error) {
    // Details stay in the logs, the browser gets a generic message
    console.error('Stripe error:', error);
    return reply(500, origin, { error: 'Checkout session could not be created' });
  }
};
```

### Environment Variables

```bash
STRIPE_RESTRICTED_KEY=rk_test_xxxxx  # Stripe restricted key
LECART_API_KEY=your-custom-key       # Your custom API key
ALLOWED_ORIGINS=https://yoursite.com,https://www.yoursite.com # Exact origins, comma-separated
```

### Frontend Configuration

```js
LeCart.init({
  lecartApiKey: 'your-custom-key',  // Must match LECART_API_KEY
  checkoutEndpoint: 'https://your-api.com/checkout',
  currency: 'USD',
  language: 'en'
});
```

---

## 🆚 Cloud vs Self-Hosted

| Feature | Cloud Service | Self-Hosted |
|---------|--------------|-------------|
| **Setup Time** | 5 minutes | 30-60 minutes |
| **Infrastructure** | Managed for you | You manage |
| **Scaling** | Automatic | You configure |
| **Cost** | Free | AWS/server costs |
| **Control** | Standard features | Full customization |
| **Updates** | Automatic | Manual |

**Recommended for most users:** Start with the cloud service. You can always migrate to self-hosted later if needed.

---

## 📝 License

MIT

## 🔗 Links

- [Dashboard](https://app.getlecart.com) - Create your free account
- [GitHub Repository](https://github.com/nicolasverlhiac/lecart-js)
- [npm Package](https://www.npmjs.com/package/lecart)
- [Report Issues](https://github.com/nicolasverlhiac/lecart-js/issues)
