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
// Le site envoie à creer-paiement { plan, interval, seats, flotte, email }.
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
// la colonne choisie donne le forfait et l'option (voir COLONNES). La requête
// envoyée à creer-paiement est inchangée pour ces trois combinaisons.

(function () {
  var COURRIEL_SOUTIEN = "mathieuh@ggestionmaa.com";
  var MESSAGE_GENERIQUE = "La page de paiement n'a pas pu être ouverte. Réessayez dans quelques minutes ou écrivez-nous à " + COURRIEL_SOUTIEN + ".";
  // Forfait proposé par la suggestion (clé de config-vente).
  var CIBLE_SUGGESTION = "pro";
  // Colonnes de la grille (valeur du bouton radio name="plan") → forfait de
  // config-vente envoyé à creer-paiement + option Flotte et entretien.
  // L'option n'est jamais ajoutée à un forfait qui l'inclut (flotte_incluse).
  var COLONNES = {
    "essentiel": { forfait: "essentiel", flotte: false },
    "essentiel-flotte": { forfait: "essentiel", flotte: true },
    "pro": { forfait: "pro", flotte: false }
  };
  var CLES_COLONNES = ["essentiel", "essentiel-flotte", "pro"];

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
    bouton.textContent = oui ? "Ouverture de la page de paiement…" : texteBouton;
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
    && prixOk(config.siege) && prixOk(config.flotte)
    && entier(config.sieges_max)
    && entier(config.sur_mesure_au_dela_de));
  if (configOk) {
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
    montrerErreur("L'achat en ligne est momentanément indisponible. Écrivez-nous à " + COURRIEL_SOUTIEN + ".");
    return;
  }

  // ---------- Affichage des montants ----------

  // 1490 → « 1 490 $ » (espaces insécables, format canadien-français).
  var formatNombre = (window.Intl && Intl.NumberFormat)
    ? new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 2 })
    : null;
  function dollars(n) {
    var texte = formatNombre ? formatNombre.format(n) : String(n);
    return texte + " $";
  }
  function parPeriode(intervalle) { return intervalle === "annee" ? "/ an" : "/ mois"; }
  function moisGratuits(f) {
    // Économie de l'annuel exprimée en mois (1 490 $ vs 12 × 149 $ → 2 mois).
    if (!f.mois) return 0;
    return Math.round((f.mois * 12 - f.annee) / f.mois);
  }
  function texteMoisGratuits(n) { return n === 1 ? "1 mois gratuit" : n + " mois gratuits"; }

  function remplir(selecteur, texte) {
    document.querySelectorAll(selecteur).forEach(function (el) { el.textContent = texte; });
  }

  // ---------- État de la page ----------

  var planInputs = form.querySelectorAll('input[name="plan"]');
  var intervalInputs = form.querySelectorAll('input[name="interval"]');
  var siegesTouches = false; // le client a-t-il changé le nombre lui-même?

  function valeurCochee(inputs) {
    for (var i = 0; i < inputs.length; i++) if (inputs[i].checked) return inputs[i].value;
    return null;
  }
  function cocher(inputs, valeur) {
    for (var i = 0; i < inputs.length; i++) inputs[i].checked = inputs[i].value === valeur;
  }
  function colonneCourante() {
    var c = valeurCochee(planInputs);
    return COLONNES[c] ? c : CLES_COLONNES[0];
  }
  function planCourant() { return COLONNES[colonneCourante()].forfait; }
  // Option Flotte achetée : seulement si la colonne la prévoit et que le
  // forfait ne l'inclut pas déjà (Pro).
  function avecFlotteColonne(c) {
    return COLONNES[c].flotte && !config.forfaits[COLONNES[c].forfait].flotte_incluse;
  }
  function nomColonne(c) {
    var f = config.forfaits[COLONNES[c].forfait];
    return COLONNES[c].flotte && !f.flotte_incluse ? f.nom + " + Flotte" : f.nom;
  }
  // Prix d'une colonne pour l'intervalle (forfait + option s'il y a lieu).
  function prixColonne(c, iv) {
    return config.forfaits[COLONNES[c].forfait][iv] + (avecFlotteColonne(c) ? config.flotte[iv] : 0);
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

  // Textes fixes tirés des réglages.
  CLES_COLONNES.forEach(function (c) {
    remplir('[data-nom="' + c + '"]', nomColonne(c));
    remplir('[data-inclus="' + c + '"]', String(config.forfaits[COLONNES[c].forfait].sieges_inclus));
  });
  remplir("[data-sur-mesure]", String(config.sur_mesure_au_dela_de));
  remplir('[data-siege="mois"]', dollars(config.siege.mois));
  remplir('[data-siege="annee"]', dollars(config.siege.annee));
  function moisGratuitsColonne(c) {
    return moisGratuits({ mois: prixColonne(c, "mois"), annee: prixColonne(c, "annee") });
  }
  var economieMax = Math.max.apply(null, CLES_COLONNES.map(moisGratuitsColonne));
  remplir("[data-economie-max]", economieMax > 0 ? texteMoisGratuits(economieMax) : "");
  // « 10 mois payés pour 12 » : affiché seulement si toutes les colonnes ont
  // la même économie annuelle.
  var economieMin = Math.min.apply(null, CLES_COLONNES.map(moisGratuitsColonne));
  remplir("[data-mois-payes]", String(12 - economieMax));
  document.querySelectorAll("[data-mois-payes-bloc]").forEach(function (el) {
    el.hidden = !(economieMax > 0 && economieMin === economieMax);
  });

  // reecrire : ramener le champ dans les limites (changement de forfait,
  // champ quitté). Pendant la frappe, on ne touche pas au champ (taper « 12 »
  // passe par « 1 », sous le minimum) : le total utilise la valeur bornée.
  function mettreAJour(reecrire) {
    var colonne = colonneCourante();
    var cle = planCourant();
    var f = config.forfaits[cle];
    var iv = intervalleCourant();
    var per = parPeriode(iv);

    // Prix des cartes (colonne Essentiel + Flotte = forfait + option).
    CLES_COLONNES.forEach(function (c) {
      remplir('[data-prix="' + c + '"]', dollars(prixColonne(c, iv)));
      var eco = document.querySelector('[data-economie="' + c + '"]');
      var n = moisGratuitsColonne(c);
      if (eco) {
        eco.hidden = !(iv === "annee" && n > 0);
        eco.textContent = n > 0 ? texteMoisGratuits(n) : "";
      }
    });
    CLES_FORFAITS.forEach(function (c) {
      remplir('[data-prix-base="' + c + '"]', dollars(config.forfaits[c][iv]));
    });
    remplir("[data-par]", per);
    remplir("[data-prix-option-flotte]", dollars(config.flotte[iv]));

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
    siegesAide.textContent = min + " utilisateurs inclus dans " + f.nom + "; "
      + dollars(config.siege[iv]) + " " + per + " par utilisateur supplémentaire. Maximum "
      + config.sieges_max + " en ligne.";
    siegesSurMesure.hidden = !(sieges > config.sur_mesure_au_dela_de);

    // Option Flotte : selon la colonne choisie.
    var avecFlotte = avecFlotteColonne(colonne);

    // Récapitulatif et total estimé.
    var lignes = [[f.nom + " (" + min + " utilisateurs inclus)", f[iv]]];
    var extra = Math.max(0, sieges - min);
    if (extra > 0) {
      lignes.push([extra + (extra > 1 ? " utilisateurs supplémentaires" : " utilisateur supplémentaire")
        + " × " + dollars(config.siege[iv]), extra * config.siege[iv]]);
    }
    if (avecFlotte) lignes.push(["Option Flotte et entretien", config.flotte[iv]]);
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
    // d'utilisateurs (forfait + utilisateurs au-delà de ses inclus, + Flotte
    // s'il ne l'inclut pas), même intervalle ; affichée quand il est égal ou
    // inférieur au total choisi, quel que soit le nombre d'utilisateurs.
    var cible = config.forfaits[CIBLE_SUGGESTION];
    var suggerer = false;
    if (suggestion && cible && cle !== CIBLE_SUGGESTION) {
      var extraCible = Math.max(0, sieges - cible.sieges_inclus);
      var totalCible = cible[iv] + extraCible * config.siege[iv]
        + (avecFlotte && !cible.flotte_incluse ? config.flotte[iv] : 0);
      suggerer = somme >= totalCible;
    }
    if (suggerer) {
      var ecart = somme - totalCible;
      var periode = iv === "annee" ? "par année" : "par mois";
      suggestionTitre.textContent = ecart > 0
        ? cible.nom + " vous coûterait " + dollars(ecart) + " de moins " + periode + "."
        : cible.nom + " est au même prix.";
      suggestionDetail.textContent = dollars(totalCible) + " " + per
        + (extraCible > 0
          ? " pour " + sieges + " utilisateurs (" + cible.sieges_inclus + " inclus + " + extraCible
            + (extraCible > 1 ? " supplémentaires" : " supplémentaire") + ")"
          : " pour jusqu'à " + cible.sieges_inclus + " utilisateurs")
        + (cible.flotte_incluse ? ", Flotte et entretien et Google Maps inclus, plus Rentabilité." : ".");
      suggestionBouton.textContent = "Passer à " + cible.nom;
    }
    if (suggestion) suggestion.hidden = !suggerer;
  }

  // Valeurs de départ.
  var defPlan = COLONNES[config.forfait_par_defaut] ? config.forfait_par_defaut : CLES_COLONNES[0];
  if (!valeurCochee(planInputs)) cocher(planInputs, defPlan);
  if (!valeurCochee(intervalInputs)) cocher(intervalInputs, config.intervalle_par_defaut === "annee" ? "annee" : "mois");
  mettreAJour(true);

  // ---------- Événements ----------

  function rafraichir() { mettreAJour(true); }
  planInputs.forEach(function (i) { i.addEventListener("change", rafraichir); });
  intervalInputs.forEach(function (i) { i.addEventListener("change", rafraichir); });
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
  // cas sont reformulés pour un client.
  function messageServeur(status, data) {
    if (status === 403) {
      return "Le paiement doit être lancé depuis le site www.ggestionmaa.com. Ouvrez la page Tarifs à cette adresse et réessayez.";
    }
    if (status === 429) {
      return "Trop de tentatives en peu de temps. Patientez une minute, puis réessayez.";
    }
    if (data && typeof data.message === "string" && data.message) {
      return data.message;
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
      montrerErreur("Indiquez un nombre d'utilisateurs entre " + f.sieges_inclus + " et " + config.sieges_max
        + ". Au-delà, écrivez-nous pour un forfait sur mesure.", siegesInput);
      return;
    }
    var email = emailInput.value.trim();
    if (!email) {
      montrerErreur("Indiquez le courriel du titulaire de la licence.", emailInput);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      montrerErreur("Ce courriel ne semble pas valide. Vérifiez-le (exemple : nom@entreprise.ca).", emailInput);
      return;
    }
    if (!consentInput.checked) {
      montrerErreur("Pour continuer, cochez la case confirmant que vous acceptez les conditions d'utilisation et le contrat de licence.", consentInput);
      return;
    }
    if (location.protocol === "file:") {
      montrerErreur("Le paiement ne fonctionne que depuis le site Web, pas depuis un fichier ouvert sur votre ordinateur.");
      return;
    }

    occupe(true);
    var status = 0;
    fetch(config.url_paiement, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plan: plan,
        interval: intervalleCourant(),
        seats: sieges,
        // Option achetée seulement avec la colonne Essentiel + Flotte (jamais
        // si le forfait l'inclut déjà, comme Pro).
        flotte: avecFlotteColonne(colonneCourante()),
        email: email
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
        montrerErreur("Impossible de joindre le service de paiement. Vérifiez votre connexion Internet et réessayez.");
      });
  });

  // Retour depuis Stripe avec le bouton Précédent (page restaurée du cache) :
  // réactiver le bouton et recalculer (les champs restaurés par le
  // navigateur peuvent différer de l'affichage).
  window.addEventListener("pageshow", function (ev) {
    if (ev.persisted) { occupe(false); mettreAJour(true); }
  });
})();
