# Versions anglaise et espagnole du site

Depuis le 2026-12-16, les pages principales du site existent en trois langues.
Le français reste la langue de référence : il est à la racine du site, l'anglais
(en-CA) est dans `/en/` et l'espagnol (neutre) dans `/es/`, **avec les mêmes noms
de fichiers**.

## Pages traduites (3 langues)

| Français (racine) | Anglais | Espagnol |
|---|---|---|
| `index.html` (`/`) | `en/index.html` (`/en/`) | `es/index.html` (`/es/`) |
| `fonctionnalites.html` | `en/fonctionnalites.html` | `es/fonctionnalites.html` |
| `tarifs.html` | `en/tarifs.html` | `es/tarifs.html` |
| `telecharger.html` | `en/telecharger.html` | `es/telecharger.html` |
| `faq.html` | `en/faq.html` | `es/faq.html` |
| `securite.html` | `en/securite.html` | `es/securite.html` |
| `garage.html` | `en/garage.html` | `es/garage.html` |
| `transport.html` | `en/transport.html` | `es/transport.html` |
| `contact.html` | `en/contact.html` | `es/contact.html` |
| `merci.html` | `en/merci.html` | `es/merci.html` |
| `soutien.html` | `en/soutien.html` | `es/soutien.html` |

Restent **en français seulement** : `privacy`, `terms`, `contrat-licence`,
`cookies`, `suppression-compte`, `bienvenue`, `avis-employes`, `qb-*`, `taxi`.
Dans les pages EN/ES, les liens vers ces pages pointent vers la version
française (`/privacy.html`, avec `hreflang="fr-CA"`) suivis de
`<span class="lang-note">(in French)</span>` ou `(en francés)`. Le pied de page
EN/ES rappelle que la version française des documents légaux fait foi.

## Règle n° 1 : toute modification de texte se fait dans les 3 versions

Changer une phrase, un prix, une option, une capture ou un lien dans une page
traduite = faire le même changement dans `xxx.html`, `en/xxx.html` et
`es/xxx.html`. Points qui se dupliquent facilement :

- **Prix** : le bloc JSON `config-vente` de `tarifs.html` existe dans les trois
  `tarifs.html` (blocs identiques, à garder identiques) ; les prix écrits en
  toutes lettres se trouvent aussi dans la FAQ (texte + JSON-LD) et le JSON-LD
  de l'accueil. Format : `149 $` en français et en espagnol, `$149` en anglais.
- **FAQ** : le JSON-LD `FAQPage` reprend mot pour mot le texte des questions
  et réponses de la page (paragraphes séparés par `\n`, puces par `- `).
- **Mentions « prochaine version »** : les commentaires
  `<!-- MENTION-PROCHAINE-VERSION ... -->` sont dans `index.html`,
  `en/index.html` et `es/index.html` (même marqueur) ; les retirer ensemble.
- **Textes affichés par JavaScript** (`script.js`, `achat.js`, `merci.js`) :
  chaque texte visible passe par `T({ fr: "...", en: "...", es: "..." })`, la
  langue étant lue dans `<html lang>`. Ajouter un message = l'écrire dans les
  trois langues. Les valeurs envoyées aux fonctions serveur ne changent jamais
  avec la langue.
- **Termes** : TPS/TVQ = « GST/QST » (anglais), « GST/QST (TPS/TVQ) »
  (espagnol). « MAA Gestion », « Groupe Gestion MAA », « Essentiel », « Pro » et
  « QuickBooks » ne se traduisent pas. Options : Flotte et entretien = Fleet and
  maintenance = Flota y mantenimiento (mêmes termes que le logiciel).

## Sélecteur de langue

Dans l'en-tête de chaque page (pas les `qb-*` ni `taxi`) : un
`<div class="lang-switch lang-switch-header">` à côté de « Télécharger » (bureau)
et un `<div class="lang-switch lang-switch-menu">` à la fin du menu
`nav.main-nav` (sous 960 px). Les deux contiennent les mêmes trois liens :
chemins absolus vers la page équivalente (`/tarifs.html`, `/en/tarifs.html`,
`/es/tarifs.html`), `lang`, `hreflang`, et `aria-current="true"` sur la langue
de la page. Sur une page française non traduite, EN et ES mènent à `/en/` et
`/es/`. Styles : « Sélecteur de langue » dans `style.css`.

Aucun témoin, aucun stockage, aucune redirection selon la langue du
navigateur : le visiteur change de langue seulement par ces liens.

## Ajouter une page traduite (ex. `privacy.html`)

1. Copier la page française dans `en/privacy.html` et `es/privacy.html`.
2. Dans les copies :
   - `<html lang="en-CA">` / `<html lang="es">` ; `og:locale` `en_CA` / `es_LA` ;
   - `canonical` et `og:url` vers `https://www.ggestionmaa.com/en/privacy.html`
     (ou `/es/`) ;
   - ressources en chemins absolus : `/style.css`, `/script.js`,
     `/favicon.ico`, `/img/...` ;
   - lien de la marque et « Accueil » vers `/en/` (ou `/es/`) ;
   - liens vers les autres pages traduites en relatif (`tarifs.html`), liens
     vers les pages restées en français en absolu avec `hreflang="fr-CA"` et la
     mention `lang-note` ;
   - traduire `<title>`, `description`, OG/Twitter, le texte, les `alt` et
     `aria-label`, l'en-tête et le pied de page (copier ceux d'une autre page
     de la même langue, avec la mention sur la version française qui fait foi).
3. Dans les **trois** versions, ajouter les balises
   `<link rel="alternate" hreflang="fr-CA|en-CA|es|x-default">` (copier le
   bloc d'une page existante) et faire pointer le sélecteur de langue vers
   `/privacy.html`, `/en/privacy.html`, `/es/privacy.html`.
4. Dans toutes les pages EN/ES qui y renvoient, retirer la mention
   « (in French) » / « (en francés) » et pointer vers la version traduite.
5. Ajouter les deux nouvelles adresses dans `sitemap.xml`.
6. Vérifier : servir le site (`python3 -m http.server` à la racine), ouvrir les
   trois versions, suivre les liens (aucun 404) et regarder la console.

## Limites connues

- Stripe revient toujours sur `/merci.html` (adresse fixée dans la fonction
  `creer-paiement`) et sa page de paiement est en français (`locale: "fr-CA"`).
  Le sélecteur de `merci.html` mène à `/en/merci.html` ou `/es/merci.html`, qui
  relisent la même session dans l'onglet. Passer la langue au serveur demande
  une modification de la fonction.
- Les messages d'erreur rédigés par les fonctions serveur sont en français : les
  pages EN/ES affichent leur propre message, suivi au besoin du détail du
  serveur « (in French) ».
- `confirmation-courriel.js` (retour du lien de confirmation Supabase) n'est
  chargé que sur l'accueil français, où Supabase renvoie.
