// Page Tarifs : achat en ligne (Stripe Checkout).
// 2026-11-27 : première version (forfait unique).
// 2026-11-28 : grille Essentiel / Pro (décision du propriétaire) : bascule
// Mensuel / Annuel, nombre d'utilisateurs, option Flotte et entretien
// (Essentiel seulement, incluse dans Pro), total estimé avant taxes.
//
// Les montants, utilisateurs inclus, l'adresse de la fonction, etc. sont dans
// le bloc JSON « config-vente » du <head> de tarifs.html : c'est le SEUL
// endroit à modifier.
//
// Le site envoie à creer-paiement { plan, seats, interval, email, flotte,
// projets, employes } (options : booléens, toujours false avec Pro).
// Le montant facturé vient du serveur (secret STRIPE_PRICES), jamais de cette
// page : le total affiché ici n'est qu'une estimation pour le client.
// Réponse de creer-paiement : { ok: true, url } (page de paiement Stripe) ou
// { ok: false, message } (message déjà rédigé en français).
// 2026-11-28 (revue F6) : redirection acceptée seulement vers
// https://checkout.stripe.com/ ; toute autre adresse affiche l'erreur générique.
// 2026-11-28 (revue F7) : suggestion « Passer à Pro » quand Essentiel avec
// utilisateurs et Flotte coûte autant ou plus que Pro (montants de config-vente).
// 2026-11-28 : comparaison au total Pro pour le même nombre d'utilisateurs
// (utilisateurs supplémentaires compris), donc aussi au-delà de 8.
// 2026-12-10 : grille en trois colonnes (W1, décision du propriétaire) :
// Essentiel, Essentiel + Flotte et Pro. La case « option Flotte » disparaît :
// la colonne choisie donnait le forfait et l'option. La requête
// envoyée à creer-paiement est inchangée pour ces trois combinaisons.
// 2026-12-12 : grille en deux colonnes (décision du propriétaire) : Essentiel
// avec trois options à cocher (Flotte et entretien, Projets, Employés) et Pro,
// qui les comprend toutes (options_incluses). Les cases sont désactivées
// quand Pro est choisi et jamais envoyées à true avec Pro.

// 2026-12-16 : page aussi offerte en anglais (/en/tarifs.html) et en espagnol
// (/es/tarifs.html). La langue vient de <html lang> ; seuls les textes
// affichés changent (dictionnaire T ci-dessous, noms d'options compris).
// La requête envoyée à creer-paiement est identique dans les trois langues.

(function () {
  var LANGUE = (function () {
    var l = (document.documentElement.lang || "fr").slice(0, 2).toLowerCase();
    return l === "en" || l === "es" ? l : "fr";
  })();
  function T(textes) { return LANGUE in textes ? textes[LANGUE] : textes.fr; }

  var COURRIEL_SOUTIEN = "mathieuh@ggestionmaa.com";
  var MESSAGE_GENERIQUE = T({
    fr: "La page de paiement n'a pas pu être ouverte. Réessayez dans quelques minutes ou écrivez-nous à ",
    en: "The payment page could not be opened. Try again in a few minutes or write to us at ",
    es: "No se pudo abrir la página de pago. Vuelva a intentarlo en unos minutos o escríbanos a "
  }) + COURRIEL_SOUTIEN + ".";
  // Noms d'options affichés en anglais et en espagnol (en français : ceux de
  // config-vente). Clés = celles de config-vente.
  var NOMS_OPTIONS = T({
    fr: null,
    en: { flotte: "Fleet and maintenance", projets: "Projects", employes: "Employees" },
    es: { flotte: "Flota y mantenimiento", projets: "Proyectos", employes: "Empleados" }
  });
  // Forfait proposé par la suggestion (clé de config-vente).
  var CIBLE_SUGGESTION = "pro";
  // Options d'Essentiel : clé de config-vente = nom de la case (name) = nom
  // du booléen envoyé à creer-paiement. Jamais ajoutées à un forfait qui les
  // comprend (options_incluses).
  var CLES_OPTIONS = ["flotte", "projets", "employes"];

  var form = document.getElementById("achat-form");
  if (!form) return;

  var emailInput = document.getElementById("a-email");
  var consentInput = document.getElementById("a-consent");
  var siegesInput = document.getElementById("a-sieges");
  var siegesMoins = document.getElementById("a-sieges-moins");
  var siegesPlus = document.getElementById("a-sieges-plus");
  var siegesAide = document.getElementById("a-sieges-aide");
  var siegesSurMesure = document.getElementById("a-sieges-sur-mesure");
  var recap = document.getElementById("a-recap");
  var total = document.getElementById("a-total");
  var suggestion = document.getElementById("a-suggestion");
  var suggestionTitre = document.getElementById("a-suggestion-titre");
  var suggestionDetail = document.getElementById("a-suggestion-detail");
  var suggestionBouton = document.getElementById("a-suggestion-bouton");
  var erreur = document.getElementById("achat-erreur");
  var bouton = document.getElementById("achat-bouton");
  var optionsBloc = document.getElementById("a-options");
  var optionsAide = document.getElementById("a-options-aide");
  var texteBouton = bouton.textContent;

  function montrerErreur(message, champ) {
    erreur.textContent = message;
    erreur.hidden = false;
    if (champ) {
      champ.setAttribute("aria-invalid", "true");
      champ.focus();
    }
  }
  function cacherErreur() {
    erreur.hidden = true;
    erreur.textContent = "";
    emailInput.removeAttribute("aria-invalid");
    consentInput.removeAttribute("aria-invalid");
    siegesInput.removeAttribute("aria-invalid");
  }
  function occupe(oui) {
    bouton.disabled = oui;
    bouton.textContent = oui ? T({
      fr: "Ouverture de la page de paiement…",
      en: "Opening the payment page…",
      es: "Abriendo la página de pago…"
    }) : texteBouton;
  }

  // ---------- Lecture et vérification des réglages ----------

  var config = null;
  try {
    config = JSON.parse(document.getElementById("config-vente").textContent);
  } catch (e) {
    config = null;
  }

  function montant(v) { return typeof v === "number" && isFinite(v) && v >= 0; }
  function entier(v) { return typeof v === "number" && Math.floor(v) === v && v >= 1; }
  function prixOk(p) { return !!(p && montant(p.mois) && montant(p.annee)); }

  var CLES_FORFAITS = ["essentiel", "pro"];
  var configOk = !!(config
    && typeof config.url_paiement === "string" && /^https:\/\//.test(config.url_paiement)
    && config.forfaits && typeof config.forfaits === "object"
    && prixOk(config.siege)
    && entier(config.sieges_max)
    && entier(config.sur_mesure_au_dela_de));
  if (configOk) {
    CLES_OPTIONS.forEach(function (cle) {
      var o = config[cle];
      if (!(prixOk(o) && typeof o.nom === "string" && o.nom)) configOk = false;
    });
    CLES_FORFAITS.forEach(function (cle) {
      var f = config.forfaits[cle];
      if (!(f && typeof f.nom === "string" && prixOk(f) && entier(f.sieges_inclus)
        && f.sieges_inclus <= config.sieges_max)) {
        configOk = false;
      }
    });
  }

  if (!configOk) {
    // Réglages illisibles (virgule ou guillemet oublié) : on n'affiche pas
    // un prix faux et on bloque l'achat.
    bouton.disabled = true;
    montrerErreur(T({
      fr: "L'achat en ligne est momentanément indisponible. Écrivez-nous à ",
      en: "Online purchase is temporarily unavailable. Write to us at ",
      es: "La compra en línea no está disponible por el momento. Escríbanos a "
    }) + COURRIEL_SOUTIEN + ".");
    return;
  }

  // ---------- Affichage des montants ----------

  // 1490 → « 1 490 $ » (espaces insécables, format canadien-français ; repris
  // tel quel en espagnol) ou « $1,490 » en anglais (format canadien-anglais).
  var formatNombre = (window.Intl && Intl.NumberFormat)
    ? new Intl.NumberFormat(LANGUE === "en" ? "en-CA" : "fr-CA", { maximumFractionDigits: 2 })
    : null;
  function dollars(n) {
    var texte = formatNombre ? formatNombre.format(n) : String(n);
    return LANGUE === "en" ? "$" + texte : texte + " $";
  }
  function parPeriode(intervalle) {
    return intervalle === "annee"
      ? T({ fr: "/ an", en: "/ year", es: "/ año" })
      : T({ fr: "/ mois", en: "/ month", es: "/ mes" });
  }
  function moisGratuits(f) {
    // Économie de l'annuel exprimée en mois (1 490 $ vs 12 × 149 $ → 2 mois).
    if (!f.mois) return 0;
    return Math.round((f.mois * 12 - f.annee) / f.mois);
  }
  function texteMoisGratuits(n) {
    return n === 1
      ? T({ fr: "1 mois gratuit", en: "1 month free", es: "1 mes gratis" })
      : n + T({ fr: " mois gratuits", en: " months free", es: " meses gratis" });
  }

  function remplir(selecteur, texte) {
    document.querySelectorAll(selecteur).forEach(function (el) { el.textContent = texte; });
  }

  // ---------- État de la page ----------

  var planInputs = form.querySelectorAll('input[name="plan"]');
  var optionInputs = {};
  CLES_OPTIONS.forEach(function (cle) { optionInputs[cle] = document.getElementById("a-option-" + cle); });
  var intervalInputs = form.querySelectorAll('input[name="interval"]');
  var siegesTouches = false; // le client a-t-il changé le nombre lui-même?

  function valeurCochee(inputs) {
    for (var i = 0; i < inputs.length; i++) if (inputs[i].checked) return inputs[i].value;
    return null;
  }
  function cocher(inputs, valeur) {
    for (var i = 0; i < inputs.length; i++) inputs[i].checked = inputs[i].value === valeur;
  }
  function planCourant() {
    var c = valeurCochee(planInputs);
    return config.forfaits[c] && CLES_FORFAITS.indexOf(c) >= 0 ? c : CLES_FORFAITS[0];
  }
  // Option achetée : cochée, et le forfait ne la comprend pas déjà (Pro).
  function optionAchetee(cle) {
    var input = optionInputs[cle];
    return !!(input && input.checked && !config.forfaits[planCourant()].options_incluses);
  }
  function intervalleCourant() {
    return valeurCochee(intervalInputs) === "annee" ? "annee" : "mois";
  }
  function siegesMin() { return config.forfaits[planCourant()].sieges_inclus; }
  function lireSieges() {
    var n = Number(siegesInput.value);
    return Math.floor(n) === n && siegesInput.value !== "" ? n : NaN;
  }
  function borner(n) {
    if (isNaN(n)) n = siegesMin();
    return Math.min(config.sieges_max, Math.max(siegesMin(), n));
  }

  // Noms d'options dans la langue de la page (affichage seulement).
  if (NOMS_OPTIONS) {
    CLES_OPTIONS.forEach(function (c) { if (NOMS_OPTIONS[c]) config[c].nom = NOMS_OPTIONS[c]; });
  }

  // Textes fixes tirés des réglages.
  CLES_FORFAITS.forEach(function (c) {
    remplir('[data-nom="' + c + '"]', config.forfaits[c].nom);
    remplir('[data-inclus="' + c + '"]', String(config.forfaits[c].sieges_inclus));
  });
  CLES_OPTIONS.forEach(function (c) { remplir('[data-option-nom="' + c + '"]', config[c].nom); });
  remplir("[data-sur-mesure]", String(config.sur_mesure_au_dela_de));
  remplir('[data-siege="mois"]', dollars(config.siege.mois));
  remplir('[data-siege="annee"]', dollars(config.siege.annee));
  // Économie de l'annuel, en mois, de chaque forfait et de chaque option.
  var economies = CLES_FORFAITS.map(function (c) { return moisGratuits(config.forfaits[c]); })
    .concat(CLES_OPTIONS.map(function (c) { return moisGratuits(config[c]); }));
  var economieMax = Math.max.apply(null, economies);
  remplir("[data-economie-max]", economieMax > 0 ? texteMoisGratuits(economieMax) : "");
  // « 10 mois payés pour 12 » : affiché seulement si forfaits et options ont
  // tous la même économie annuelle.
  var economieMin = Math.min.apply(null, economies);
  remplir("[data-mois-payes]", String(12 - economieMax));
  document.querySelectorAll("[data-mois-payes-bloc]").forEach(function (el) {
    el.hidden = !(economieMax > 0 && economieMin === economieMax);
  });

  // reecrire : ramener le champ dans les limites (changement de forfait,
  // champ quitté). Pendant la frappe, on ne touche pas au champ (taper « 12 »
  // passe par « 1 », sous le minimum) : le total utilise la valeur bornée.
  function mettreAJour(reecrire) {
    var cle = planCourant();
    var f = config.forfaits[cle];
    var iv = intervalleCourant();
    var per = parPeriode(iv);

    // Prix des cartes et des options.
    CLES_FORFAITS.forEach(function (c) {
      remplir('[data-prix="' + c + '"]', dollars(config.forfaits[c][iv]));
      var eco = document.querySelector('[data-economie="' + c + '"]');
      var n = moisGratuits(config.forfaits[c]);
      if (eco) {
        eco.hidden = !(iv === "annee" && n > 0);
        eco.textContent = n > 0 ? texteMoisGratuits(n) : "";
      }
    });
    CLES_OPTIONS.forEach(function (c) { remplir('[data-prix-option="' + c + '"]', dollars(config[c][iv])); });
    remplir("[data-par]", per);

    // Options : cochables seulement si le forfait ne les comprend pas (la
    // case garde son état pour un retour à Essentiel).
    if (optionsBloc) optionsBloc.disabled = !!f.options_incluses;
    if (optionsAide) {
      var base = config.forfaits[CLES_FORFAITS[0]].nom;
      optionsAide.textContent = f.options_incluses
        ? T({
          fr: "Les trois options sont comprises dans " + f.nom + ". Choisissez " + base + " pour les ajouter une à une.",
          en: "All three options are included in " + f.nom + ". Choose " + base + " to add them one by one.",
          es: "Las tres opciones están incluidas en " + f.nom + ". Elija " + base + " para agregarlas una por una."
        })
        : T({
          fr: "Cochez les options voulues; leur prix s'ajoute au total.",
          en: "Check the options you want; their price is added to the total.",
          es: "Marque las opciones que desee; su precio se suma al total."
        });
    }

    // Utilisateurs : minimum = inclus du forfait, maximum = sieges_max.
    var min = f.sieges_inclus;
    siegesInput.min = String(min);
    siegesInput.max = String(config.sieges_max);
    var n = lireSieges();
    if (!siegesTouches) n = min;
    else if (reecrire === true) n = borner(n);
    if (!isNaN(n) && String(n) !== siegesInput.value) siegesInput.value = String(n);
    var sieges = borner(n);
    siegesMoins.disabled = sieges <= min;
    siegesPlus.disabled = sieges >= config.sieges_max;
    siegesAide.textContent = T({
      fr: min + " utilisateurs inclus dans " + f.nom + "; "
        + dollars(config.siege[iv]) + " " + per + " par utilisateur supplémentaire. Maximum "
        + config.sieges_max + " en ligne.",
      en: min + " users included in " + f.nom + "; "
        + dollars(config.siege[iv]) + " " + per + " per additional user. Maximum "
        + config.sieges_max + " online.",
      es: min + " usuarios incluidos en " + f.nom + "; "
        + dollars(config.siege[iv]) + " " + per + " por usuario adicional. Máximo "
        + config.sieges_max + " en línea."
    });
    siegesSurMesure.hidden = !(sieges > config.sur_mesure_au_dela_de);

    // Récapitulatif et total estimé.
    var lignes = [[f.nom + " (" + min + T({ fr: " utilisateurs inclus)", en: " users included)", es: " usuarios incluidos)" }), f[iv]]];
    var extra = Math.max(0, sieges - min);
    if (extra > 0) {
      lignes.push([extra + (extra > 1
        ? T({ fr: " utilisateurs supplémentaires", en: " additional users", es: " usuarios adicionales" })
        : T({ fr: " utilisateur supplémentaire", en: " additional user", es: " usuario adicional" }))
        + " × " + dollars(config.siege[iv]), extra * config.siege[iv]]);
    }
    CLES_OPTIONS.forEach(function (c) {
      if (optionAchetee(c)) {
        lignes.push([T({ fr: "Option ", en: "", es: "Opción " }) + config[c].nom + T({ fr: "", en: " option", es: "" }), config[c][iv]]);
      }
    });
    recap.textContent = "";
    var somme = 0;
    lignes.forEach(function (l) {
      somme += l[1];
      var li = document.createElement("li");
      var a = document.createElement("span");
      var b = document.createElement("span");
      a.textContent = l[0];
      b.textContent = dollars(l[1]);
      li.appendChild(a);
      li.appendChild(b);
      recap.appendChild(li);
    });
    total.textContent = dollars(somme) + " " + per;

    // Suggestion : total du forfait cible (Pro) pour le même nombre
    // d'utilisateurs (forfait + utilisateurs au-delà de ses inclus, + options
    // cochées s'il ne les comprend pas), même intervalle ; affichée quand il
    // est égal ou inférieur au total choisi, quel que soit le nombre
    // d'utilisateurs.
    var cible = config.forfaits[CIBLE_SUGGESTION];
    var suggerer = false;
    if (suggestion && cible && cle !== CIBLE_SUGGESTION) {
      var extraCible = Math.max(0, sieges - cible.sieges_inclus);
      var totalCible = cible[iv] + extraCible * config.siege[iv];
      if (!cible.options_incluses) {
        CLES_OPTIONS.forEach(function (c) { if (optionAchetee(c)) totalCible += config[c][iv]; });
      }
      suggerer = somme >= totalCible;
    }
    if (suggerer) {
      var ecart = somme - totalCible;
      var periode = iv === "annee"
        ? T({ fr: "par année", en: "per year", es: "al año" })
        : T({ fr: "par mois", en: "per month", es: "al mes" });
      suggestionTitre.textContent = ecart > 0
        ? T({
          fr: cible.nom + " vous coûterait " + dollars(ecart) + " de moins " + periode + ".",
          en: cible.nom + " would cost you " + dollars(ecart) + " less " + periode + ".",
          es: cible.nom + " le costaría " + dollars(ecart) + " menos " + periode + "."
        })
        : T({ fr: cible.nom + " est au même prix.", en: cible.nom + " costs the same.", es: cible.nom + " cuesta lo mismo." });
      var supp = extraCible > 1
        ? T({ fr: " supplémentaires", en: " additional", es: " adicionales" })
        : T({ fr: " supplémentaire", en: " additional", es: " adicional" });
      suggestionDetail.textContent = dollars(totalCible) + " " + per
        + (extraCible > 0
          ? T({
            fr: " pour " + sieges + " utilisateurs (" + cible.sieges_inclus + " inclus + " + extraCible + supp + ")",
            en: " for " + sieges + " users (" + cible.sieges_inclus + " included + " + extraCible + supp + ")",
            es: " para " + sieges + " usuarios (" + cible.sieges_inclus + " incluidos + " + extraCible + supp + ")"
          })
          : T({
            fr: " pour jusqu'à " + cible.sieges_inclus + " utilisateurs",
            en: " for up to " + cible.sieges_inclus + " users",
            es: " para hasta " + cible.sieges_inclus + " usuarios"
          }))
        + (cible.options_incluses
          ? T({
            fr: ", options " + config.flotte.nom + ", " + config.projets.nom + " et " + config.employes.nom
              + " comprises, Google Maps et Rentabilité inclus.",
            en: ", " + config.flotte.nom + ", " + config.projets.nom + " and " + config.employes.nom
              + " options included, Google Maps and Profitability included.",
            es: ", opciones " + config.flotte.nom + ", " + config.projets.nom + " y " + config.employes.nom
              + " incluidas, Google Maps y Rentabilidad incluidos."
          })
          : ".");
      suggestionBouton.textContent = T({ fr: "Passer à ", en: "Switch to ", es: "Cambiar a " }) + cible.nom;
    }
    if (suggestion) suggestion.hidden = !suggerer;
  }

  // Valeurs de départ.
  var defPlan = CLES_FORFAITS.indexOf(config.forfait_par_defaut) >= 0 ? config.forfait_par_defaut : CLES_FORFAITS[0];
  if (!valeurCochee(planInputs)) cocher(planInputs, defPlan);
  if (!valeurCochee(intervalInputs)) cocher(intervalInputs, config.intervalle_par_defaut === "annee" ? "annee" : "mois");
  mettreAJour(true);

  // ---------- Événements ----------

  function rafraichir() { mettreAJour(true); }
  planInputs.forEach(function (i) { i.addEventListener("change", rafraichir); });
  intervalInputs.forEach(function (i) { i.addEventListener("change", rafraichir); });
  CLES_OPTIONS.forEach(function (c) {
    if (optionInputs[c]) optionInputs[c].addEventListener("change", rafraichir);
  });
  siegesInput.addEventListener("input", function () {
    siegesTouches = true;
    siegesInput.removeAttribute("aria-invalid");
    mettreAJour(false);
  });
  // Champ vidé ou hors limites, puis quitté : on ramène à la valeur permise
  // la plus proche.
  siegesInput.addEventListener("change", rafraichir);
  function pas(delta) {
    siegesTouches = true;
    var n = lireSieges();
    siegesInput.value = String(borner((isNaN(n) ? siegesMin() : n) + delta));
    siegesInput.removeAttribute("aria-invalid");
    mettreAJour(true);
  }
  siegesMoins.addEventListener("click", function () { pas(-1); });
  siegesPlus.addEventListener("click", function () { pas(1); });
  if (suggestionBouton) {
    suggestionBouton.addEventListener("click", function () {
      cocher(planInputs, CIBLE_SUGGESTION);
      mettreAJour(true);
      // Le bouton disparaît : on garde le focus sur le forfait choisi.
      var radio = document.getElementById("a-plan-" + CIBLE_SUGGESTION);
      if (radio) radio.focus();
    });
  }

  // Messages d'erreur : ceux du serveur sont déjà en français ; quelques
  // cas sont reformulés pour un client. En anglais ou en espagnol, notre
  // message générique, suivi de celui du serveur en précisant sa langue.
  function messageServeur(status, data) {
    if (status === 403) {
      return T({
        fr: "Le paiement doit être lancé depuis le site www.ggestionmaa.com. Ouvrez la page Tarifs à cette adresse et réessayez.",
        en: "Payment must be started from the www.ggestionmaa.com website. Open the Pricing page at that address and try again.",
        es: "El pago debe iniciarse desde el sitio www.ggestionmaa.com. Abra la página Precios en esa dirección y vuelva a intentarlo."
      });
    }
    if (status === 429) {
      return T({
        fr: "Trop de tentatives en peu de temps. Patientez une minute, puis réessayez.",
        en: "Too many attempts in a short time. Wait a minute, then try again.",
        es: "Demasiados intentos en poco tiempo. Espere un minuto y vuelva a intentarlo."
      });
    }
    if (data && typeof data.message === "string" && data.message) {
      if (LANGUE === "fr") return data.message;
      return MESSAGE_GENERIQUE + T({ fr: "", en: " Details (in French): ", es: " Detalles (en francés): " }) + data.message;
    }
    return MESSAGE_GENERIQUE;
  }

  // Seule la page de paiement Stripe est une destination permise.
  function urlPaiementPermise(adresse) {
    if (typeof adresse !== "string") return false;
    try {
      var u = new URL(adresse);
      return u.protocol === "https:" && u.hostname === "checkout.stripe.com";
    } catch (e) {
      return false;
    }
  }

  emailInput.addEventListener("input", function () { emailInput.removeAttribute("aria-invalid"); });
  consentInput.addEventListener("change", function () { consentInput.removeAttribute("aria-invalid"); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (bouton.disabled) return;
    cacherErreur();

    var plan = planCourant();
    var f = config.forfaits[plan];
    var sieges = lireSieges();
    if (isNaN(sieges) || sieges < f.sieges_inclus || sieges > config.sieges_max) {
      montrerErreur(T({
        fr: "Indiquez un nombre d'utilisateurs entre " + f.sieges_inclus + " et " + config.sieges_max
          + ". Au-delà, écrivez-nous pour un forfait sur mesure.",
        en: "Enter a number of users between " + f.sieges_inclus + " and " + config.sieges_max
          + ". Beyond that, write to us for a custom plan.",
        es: "Indique un número de usuarios entre " + f.sieges_inclus + " y " + config.sieges_max
          + ". Más allá, escríbanos para un plan a medida."
      }), siegesInput);
      return;
    }
    var email = emailInput.value.trim();
    if (!email) {
      montrerErreur(T({
        fr: "Indiquez le courriel du titulaire de la licence.",
        en: "Enter the license holder's email.",
        es: "Indique el correo electrónico del titular de la licencia."
      }), emailInput);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      montrerErreur(T({
        fr: "Ce courriel ne semble pas valide. Vérifiez-le (exemple : nom@entreprise.ca).",
        en: "This email doesn't seem valid. Check it (example: name@company.ca).",
        es: "Este correo electrónico no parece válido. Revíselo (ejemplo: nombre@empresa.ca)."
      }), emailInput);
      return;
    }
    if (!consentInput.checked) {
      montrerErreur(T({
        fr: "Pour continuer, cochez la case confirmant que vous acceptez les conditions d'utilisation et le contrat de licence.",
        en: "To continue, check the box confirming that you accept the terms of use and the license agreement.",
        es: "Para continuar, marque la casilla que confirma que acepta las condiciones de uso y el contrato de licencia."
      }), consentInput);
      return;
    }
    if (location.protocol === "file:") {
      montrerErreur(T({
        fr: "Le paiement ne fonctionne que depuis le site Web, pas depuis un fichier ouvert sur votre ordinateur.",
        en: "Payment only works from the website, not from a file opened on your computer.",
        es: "El pago solo funciona desde el sitio web, no desde un archivo abierto en su computadora."
      }));
      return;
    }

    occupe(true);
    var status = 0;
    fetch(config.url_paiement, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Options : true seulement si cochées et que le forfait ne les
      // comprend pas déjà (toujours false avec Pro).
      body: JSON.stringify({
        plan: plan,
        seats: sieges,
        interval: intervalleCourant(),
        email: email,
        flotte: optionAchetee("flotte"),
        projets: optionAchetee("projets"),
        employes: optionAchetee("employes")
      })
    })
      .then(function (res) {
        status = res.status;
        return res.json().catch(function () { return null; });
      })
      .then(function (data) {
        if (data && data.ok) {
          if (urlPaiementPermise(data.url)) {
            window.location.href = data.url;
            return; // le bouton reste désactivé pendant la redirection
          }
          // Réponse « ok » mais adresse inattendue : on ne suit pas.
          occupe(false);
          montrerErreur(MESSAGE_GENERIQUE);
          return;
        }
        occupe(false);
        montrerErreur(messageServeur(status, data));
      })
      .catch(function () {
        occupe(false);
        montrerErreur(T({
          fr: "Impossible de joindre le service de paiement. Vérifiez votre connexion Internet et réessayez.",
          en: "The payment service can't be reached. Check your Internet connection and try again.",
          es: "No se puede contactar con el servicio de pago. Revise su conexión a Internet y vuelva a intentarlo."
        }));
      });
  });

  // Retour depuis Stripe avec le bouton Précédent (page restaurée du cache) :
  // réactiver le bouton et recalculer (les champs restaurés par le
  // navigateur peuvent différer de l'affichage).
  window.addEventListener("pageshow", function (ev) {
    if (ev.persisted) { occupe(false); mettreAJour(true); }
  });
})();
