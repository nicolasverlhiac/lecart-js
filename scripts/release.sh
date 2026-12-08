#!/bin/bash

# Script de release pour LeCart
# Usage: ./scripts/release.sh [patch|minor|major]
#
# La nouvelle version est d'abord publiée sous le dist-tag « next » : les sites qui chargent
# LeCart sans numéro de version (https://unpkg.com/lecart/dist/lecart.min.js) restent sur
# l'ancienne. Elle ne passe en « latest » qu'une fois servie par unpkg et jsDelivr, car juste
# après une publication le CDN de npm peut répondre 404 sur le tarball pendant quelques minutes,
# et ces CDN répondent alors en erreur (constaté à la publication de la 1.6.0, puis de la 1.7.0
# avec des 404 et des 500 sur unpkg pendant plusieurs minutes).
#
# Ce passage par next ne protège pas les plages de versions : unpkg et jsDelivr résolvent « lecart@1 » vers
# la plus haute version publiée qui correspond, sans tenir compte des dist-tags, donc vers la
# nouvelle dès que npm la liste, même sous next (constaté à la publication de la 1.7.0). Les sites
# en lecart@1 changent de version à la publication et peuvent recevoir les mêmes erreurs : seules
# les URL avec une version exacte (lecart@1.7.0) ne bougent jamais.
#
# Avec la double authentification npm, la publication et le passage en latest demandent chacun une
# validation dans le navigateur, et chaque demande expire au bout de 5 minutes environ.
#
# Variables facultatives :
#   CDN_WAIT_TIMEOUT  attente maximale des CDN, en secondes (défaut : 900)
#   CDN_POLL_INTERVAL intervalle entre deux vérifications, en secondes (défaut : 15)

set -e  # Arrêter en cas d'erreur

# Couleurs pour les messages
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Fonction pour afficher les messages
info() {
    echo -e "${BLUE}ℹ${NC} $1"
}

success() {
    echo -e "${GREEN}✓${NC} $1"
}

warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

error() {
    echo -e "${RED}✗${NC} $1"
    exit 1
}

# Vérifier qu'on est sur la branche main
CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$CURRENT_BRANCH" != "main" ]; then
    error "Vous devez être sur la branche 'main' pour créer une release (branche actuelle: $CURRENT_BRANCH)"
fi

# Vérifier qu'il n'y a pas de modifications non commitées
if ! git diff-index --quiet HEAD --; then
    error "Il y a des modifications non commitées. Veuillez commit ou stash vos changements."
fi

# Vérifier que la branche est à jour avec origin
info "Vérification de la synchronisation avec origin..."
git fetch origin
LOCAL=$(git rev-parse @)
REMOTE=$(git rev-parse @{u})
if [ "$LOCAL" != "$REMOTE" ]; then
    error "Votre branche n'est pas synchronisée avec origin. Faites 'git pull' d'abord."
fi

# Déterminer le type de version (patch par défaut)
VERSION_TYPE=${1:-patch}

if [[ ! "$VERSION_TYPE" =~ ^(patch|minor|major)$ ]]; then
    error "Type de version invalide. Utilisez: patch, minor, ou major"
fi

info "Type de release: ${VERSION_TYPE}"

PACKAGE_NAME=$(node -p "require('./package.json').name")
CDN_WAIT_TIMEOUT=${CDN_WAIT_TIMEOUT:-900}
CDN_POLL_INTERVAL=${CDN_POLL_INTERVAL:-15}

if [[ ! "$CDN_WAIT_TIMEOUT" =~ ^[0-9]+$ || ! "$CDN_POLL_INTERVAL" =~ ^[1-9][0-9]*$ ]]; then
    error "CDN_WAIT_TIMEOUT et CDN_POLL_INTERVAL doivent être des nombres entiers de secondes."
fi

# Vérifier que npm est connecté
if ! npm whoami &> /dev/null; then
    error "Vous n'êtes pas connecté à npm. Faites 'npm login' d'abord."
fi

NPM_USER=$(npm whoami)
success "Connecté à npm en tant que: $NPM_USER"

# Vérifications avant toute modification
info "Lint et vérification des types..."
if ! npm run lint || ! npm run typecheck; then
    error "Le lint ou la vérification des types a échoué."
fi
success "Lint et types OK"

info "Exécution des tests..."
if ! npm test; then
    error "Les tests ont échoué. Corrigez-les avant de créer une release."
fi
success "Tests passés"

# Bumper la version AVANT le build : le numéro est injecté dans le bundle
# (LeCart.version et URL de la feuille de style par défaut)
info "Bump de la version ($VERSION_TYPE)..."
NEW_VERSION=$(npm version $VERSION_TYPE --no-git-tag-version)
VERSION=${NEW_VERSION#v}
success "Nouvelle version: $NEW_VERSION"

restore_version() {
    git checkout -- package.json package-lock.json
}

# Builder le projet (rollup vide dist/ avant d'écrire)
info "Build du projet..."
if ! npm run build; then
    restore_version
    error "Le build a échoué. package.json est revenu à la version précédente."
fi
success "Build réussi"

# Contrôle du contenu du paquet avant publication
info "Contrôle du contenu du paquet..."
PACK_FILES=$(npm pack --dry-run --json 2>/dev/null | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{console.log(JSON.parse(d)[0].files.map(f=>f.path).join('\n'))})")
for expected in dist/lecart.js dist/lecart.min.js dist/lecart.esm.js dist/lecart.cjs dist/lecart.d.ts dist/lecart.css; do
    if ! grep -qx "$expected" <<< "$PACK_FILES"; then
        restore_version
        error "$expected manque dans le paquet."
    fi
done
if grep -q "__LECART_VERSION__" dist/*.js dist/*.cjs || [ "$(node -p "require('./dist/lecart.cjs').version")" != "$VERSION" ]; then
    restore_version
    error "La version $VERSION n'a pas été injectée dans dist/lecart.min.js."
fi
success "Paquet complet ($(wc -l <<< "$PACK_FILES" | tr -d ' ') fichiers, version $VERSION injectée)"

# Commit des changements de version
info "Commit du changement de version..."
git add package.json package-lock.json
git commit -m "chore: Release $NEW_VERSION"

# Créer le tag git
info "Création du tag $NEW_VERSION..."
git tag -a "$NEW_VERSION" -m "Release $NEW_VERSION"

# Pousser les changements et le tag
info "Push vers origin..."
git push origin main
git push origin "$NEW_VERSION"
success "Changements et tag poussés"

# Publier sur npm sans toucher à « latest »
info "Publication sur npm sous le dist-tag next..."
if ! npm publish --tag next; then
    error "La publication npm a échoué. Le commit et le tag $NEW_VERSION sont déjà poussés : relancez 'npm publish --tag next', puis 'npm dist-tag add $PACKAGE_NAME@$VERSION latest' quand unpkg et jsDelivr servent la version."
fi
success "$PACKAGE_NAME@$VERSION publié sous next (latest inchangé)"

# Attendre que les CDN servent la nouvelle version (adresses avec numéro de version)
CDN_URLS=(
    "https://unpkg.com/$PACKAGE_NAME@$VERSION/dist/lecart.min.js"
    "https://unpkg.com/$PACKAGE_NAME@$VERSION/dist/lecart.css"
    "https://cdn.jsdelivr.net/npm/$PACKAGE_NAME@$VERSION/dist/lecart.min.js"
    "https://cdn.jsdelivr.net/npm/$PACKAGE_NAME@$VERSION/dist/lecart.css"
)
MAX_ATTEMPTS=$(( (CDN_WAIT_TIMEOUT + CDN_POLL_INTERVAL - 1) / CDN_POLL_INTERVAL ))
[ "$MAX_ATTEMPTS" -lt 1 ] && MAX_ATTEMPTS=1

info "Attente des CDN (${CDN_WAIT_TIMEOUT} s au plus)..."
for url in "${CDN_URLS[@]}"; do
    attempt=1
    while true; do
        status=$(curl -s -o /dev/null -w "%{http_code}" --max-time 20 "$url" || true)
        if [ "$status" = "200" ]; then
            success "$url"
            break
        fi
        if [ "$attempt" -ge "$MAX_ATTEMPTS" ]; then
            error "$url répond encore $status. $PACKAGE_NAME@$VERSION est publié sous next mais latest n'a pas bougé : quand les CDN servent la version, lancez 'npm dist-tag add $PACKAGE_NAME@$VERSION latest'."
        fi
        warning "$url répond $status, nouvel essai dans ${CDN_POLL_INTERVAL} s"
        attempt=$((attempt + 1))
        sleep "$CDN_POLL_INTERVAL"
    done
done

# Faire de la nouvelle version la version par défaut
info "Passage de $PACKAGE_NAME@$VERSION en latest..."
# Signal sonore : la validation npm arrive après l'attente des CDN, et elle expire vite
printf '\a'
warning "Si npm demande une validation, faites-la tout de suite : la demande expire au bout de 5 minutes environ."
if ! npm dist-tag add "$PACKAGE_NAME@$VERSION" latest; then
    error "Le passage en latest a échoué. $PACKAGE_NAME@$VERSION reste publié sous next : relancez 'npm dist-tag add $PACKAGE_NAME@$VERSION latest' (une erreur 404 sur /-/v1/done veut dire que la demande de validation a expiré)."
fi
success "Package publié sur npm: https://www.npmjs.com/package/$PACKAGE_NAME"

# Message final
echo ""
success "Release $NEW_VERSION créée avec succès! 🎉"
echo ""
info "Prochaines étapes:"
echo "  1. Créer la release GitHub: https://github.com/nicolasverlhiac/lecart-js/releases/new?tag=$NEW_VERSION"
echo "  2. Vérifier le package npm: https://www.npmjs.com/package/$PACKAGE_NAME"
echo "  3. Les sites en lecart@1 sont déjà passés à $VERSION ; ceux qui épinglent une version exacte ne changent pas : y mettre à jour le numéro de version et l'empreinte integrity"
echo ""
