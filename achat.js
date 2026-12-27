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
// Essentiel et Pro : le site envoie à creer-paiement { plan, seats, interval,
// email, flotte, projets, employes } (options : booléens, toujours false avec
// Pro).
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
// 2026-12-27 : maximum en ligne de 20 utilisateurs. Au maximum, la page suggère
// le forfait 50 utilisateurs (carte #forfait-50, liens de paiement Stripe) ou
// une soumission.
// 2026-12-27 (suite) : tous les forfaits de config-vente sont des cartes à
// cocher (plus de liste écrite ici). Un forfait avec « liens_paiement »
// (Forfait 50) a un nombre d'utilisateurs fixe et s'achète par un lien de
// paiement Stripe : rien n'est envoyé à creer-paiement, aucun renseignement
// n'est ajouté à l'adresse et le courriel est demandé par Stripe. Ajouter un
// forfait = un bloc dans config-vente et une carte, sans changer ce fichier.

(function () {
  var COURRIEL_SOUTIEN = "mathieuh@ggestionmaa.com";
  var MESSAGE_GENERIQUE = "La page de paiement n'a pas pu être ouverte. Réessayez dans quelques minutes ou écrivez-nous à " + COURRIEL_SOUTIEN + ".";
  // Forfait proposé par la suggestion (clé de config-vente).
  var CIBLE_SUGGESTION = "pro";
  // Forfait de base : premier de la liste, seul à offrir les options à cocher.
  var FORFAIT_BASE = "essentiel";
  // Options d'Essentiel : clé de config-vente = nom de la case (name) = nom
  // du booléen envoyé à creer-paiement. Jamais ajoutées à un forfait qui les
  // comprend (options_incluses).
  var CLES_OPTIONS = ["flotte", "projets", "employes"];

  var form = document.getElementById("achat-form");
  if (!form) return;

  var emailInput = document.getElementById("a-email");
  var consentInput = document.getElementById("a-consent");
  var emailChamp = document.getElementById("a-email-champ");
  var emailLien = document.getElementById("a-email-lien");
  var siegesChamp = document.getElementById("a-sieges-champ");
  var siegesFixe = document.getElementById("a-sieges-fixe");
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

  // Seule une adresse https de cet hôte exact est une destination permise.
  function adressePermise(adresse, hote) {
    if (typeof adresse !== "string") return false;
    try {
      var u = new URL(adresse);
      return u.protocol === "https:" && u.hostname === hote;
    } catch (e) {
      return false;
    }
  }
  function lienPaiementPermis(adresse) { return adressePermise(adresse, "buy.stripe.com"); }
  // Forfait à nombre d'utilisateurs fixe, acheté par un lien de paiement Stripe.
  function parLien(f) { return f.liens_paiement !== undefined; }

  var planInputs = form.querySelectorAll('input[name="plan"]');
  var CLES_FORFAITS = [];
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
    // Forfaits de config-vente, dans leur ordre, le forfait de base en premier.
    CLES_FORFAITS = [FORFAIT_BASE].concat(Object.keys(config.forfaits).filter(function (cle) {
      return cle !== FORFAIT_BASE;
    }));
    CLES_FORFAITS.forEach(function (cle) {
      var f = config.forfaits[cle];
      if (!(f && typeof f.nom === "string" && prixOk(f) && entier(f.sieges_inclus))) {
        configOk = false;
      } else if (parLien(f)) {
        // Le lien facture un prix fixe : deux adresses Stripe, et les options
        // comprises (elles ne pourraient pas s'ajouter au paiement).
        var liens = f.liens_paiement;
        if (!(liens && lienPaiementPermis(liens.mois) && lienPaiementPermis(liens.annee)
          && f.options_incluses === true)) {
          configOk = false;
        }
      } else if (f.sieges_inclus > config.sieges_max) {
        configOk = false;
      }
    });
    if (CLES_FORFAITS.indexOf(CIBLE_SUGGESTION) < 0) configOk = false;
    // Carte sans bloc dans config-vente : la page afficherait un autre forfait
    // que celui qui est coché.
    planInputs.forEach(function (i) {
      if (CLES_FORFAITS.indexOf(i.value) < 0) configOk = false;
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

  var optionInputs = {};
  CLES_OPTIONS.forEach(function (cle) { optionInputs[cle] = document.getElementById("a-option-" + cle); });
  var intervalInputs = form.querySelectorAll('input[name="interval"]');
  var siegesTouches = false; // le client a-t-il changé le nombre lui-même?
  var forfaitAffiche = null; // forfait du dernier affichage

  function valeurCochee(inputs) {
    for (var i = 0; i < inputs.length; i++) if (inputs[i].checked) return inputs[i].value;
    return null;
  }
  function cocher(inputs, valeur) {
    for (var i = 0; i < inputs.length; i++) inputs[i].checked = inputs[i].value === valeur;
  }
  function planCourant() {
    var c = valeurCochee(planInputs);
    return CLES_FORFAITS.indexOf(c) >= 0 ? c : CLES_FORFAITS[0];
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
    var fixe = parLien(f);

    // Passage d'un mode d'achat à l'autre : un message d'erreur pourrait viser
    // un champ qui disparaît.
    if (forfaitAffiche !== null && parLien(config.forfaits[forfaitAffiche]) !== fixe) cacherErreur();
    forfaitAffiche = cle;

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
      optionsAide.textContent = f.options_incluses
        ? "Les trois options sont comprises dans " + (/^forfait /i.test(f.nom) ? "le " : "") + f.nom + ". Choisissez " + config.forfaits[CLES_FORFAITS[0]].nom + " pour les ajouter une à une."
        : "Cochez les options voulues; leur prix s'ajoute au total.";
    }

    // Forfait acheté par lien : nombre d'utilisateurs fixe, courriel demandé
    // par Stripe.
    siegesChamp.hidden = fixe;
    siegesFixe.hidden = !fixe;
    siegesFixe.textContent = fixe ? f.sieges_inclus + " utilisateurs inclus. Nombre fixe pour ce forfait." : "";
    emailChamp.hidden = fixe;
    emailInput.required = !fixe;
    emailLien.hidden = !fixe;

    // Utilisateurs : minimum = inclus du forfait, maximum = sieges_max. Avec un
    // nombre fixe, on ne touche pas au champ masqué : il garde le choix du
    // client pour un retour à Essentiel ou à Pro.
    var min = f.sieges_inclus;
    var sieges = min;
    if (!fixe) {
      siegesInput.min = String(min);
      siegesInput.max = String(config.sieges_max);
      var n = lireSieges();
      if (!siegesTouches) n = min;
      else if (reecrire === true) n = borner(n);
      if (!isNaN(n) && String(n) !== siegesInput.value) siegesInput.value = String(n);
      sieges = borner(n);
      siegesMoins.disabled = sieges <= min;
      siegesPlus.disabled = sieges >= config.sieges_max;
      siegesAide.textContent = min + " utilisateurs inclus dans " + f.nom + ". "
        + dollars(config.siege[iv]) + " " + per + " par utilisateur supplémentaire. Maximum "
        + config.sieges_max + " en ligne.";
      // Affichée dès que le seuil est atteint (seuil = maximum en ligne) : la
      // page pointe alors vers le forfait 50 utilisateurs ou la soumission.
      siegesSurMesure.hidden = !(sieges >= config.sur_mesure_au_dela_de);
    }

    // Récapitulatif et total estimé.
    var lignes = [[f.nom + " (" + min + " utilisateurs inclus)", f[iv]]];
    var extra = Math.max(0, sieges - min);
    if (extra > 0) {
      lignes.push([extra + (extra > 1 ? " utilisateurs supplémentaires" : " utilisateur supplémentaire")
        + " × " + dollars(config.siege[iv]), extra * config.siege[iv]]);
    }
    CLES_OPTIONS.forEach(function (c) {
      if (optionAchetee(c)) lignes.push(["Option " + config[c].nom, config[c][iv]]);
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
    // d'utilisateurs. Jamais avec un forfait à nombre fixe.
    var cible = config.forfaits[CIBLE_SUGGESTION];
    var suggerer = false;
    if (suggestion && cible && cle !== CIBLE_SUGGESTION && !fixe) {
      var extraCible = Math.max(0, sieges - cible.sieges_inclus);
      var totalCible = cible[iv] + extraCible * config.siege[iv];
      if (!cible.options_incluses) {
        CLES_OPTIONS.forEach(function (c) { if (optionAchetee(c)) totalCible += config[c][iv]; });
      }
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
        + (cible.options_incluses
          ? ", options " + config.flotte.nom + ", " + config.projets.nom + " et " + config.employes.nom
            + " comprises, Google Maps et Rentabilité inclus."
          : ".");
      suggestionBouton.textContent = "Passer à " + cible.nom;
    }
    if (suggestion) suggestion.hidden = !suggerer;
  }

  // Radio du forfait dont la carte est visée par une ancre (« #forfait-50 »),
  // ou null.
  function radioDeLAncre(ancre) {
    var carte = ancre && ancre.length > 1 ? document.getElementById(ancre.slice(1)) : null;
    return carte && carte.classList.contains("plan-option") ? carte.querySelector('input[name="plan"]') : null;
  }

  // Valeurs de départ : choix restauré par le navigateur, sinon carte visée par
  // l'adresse, sinon forfait par défaut.
  var defPlan = CLES_FORFAITS.indexOf(config.forfait_par_defaut) >= 0 ? config.forfait_par_defaut : CLES_FORFAITS[0];
  var radioAdresse = radioDeLAncre(location.hash);
  if (!valeurCochee(planInputs)) cocher(planInputs, radioAdresse ? radioAdresse.value : defPlan);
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

  // Lien vers la carte d'un forfait : la page défile jusqu'à elle (comportement
  // normal du lien) et le forfait est coché.
  document.querySelectorAll('a[href^="#"]').forEach(function (lien) {
    var radio = radioDeLAncre(lien.getAttribute("href"));
    if (!radio) return;
    lien.addEventListener("click", function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // nouvel onglet
      cocher(planInputs, radio.value);
      mettreAJour(true);
      // Après le défilement du lien, qui retire le focus.
      setTimeout(function () { radio.focus({ preventScroll: true }); }, 0);
    });
  });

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

  // creer-paiement renvoie toujours une page de cet hôte.
  function urlPaiementPermise(adresse) { return adressePermise(adresse, "checkout.stripe.com"); }

  // Vrai si la case est cochée ; sinon, affiche le message.
  function consentementDonne() {
    if (consentInput.checked) return true;
    montrerErreur("Pour continuer, cochez la case confirmant que vous acceptez les conditions d'utilisation et le contrat de licence.", consentInput);
    return false;
  }

  emailInput.addEventListener("input", function () { emailInput.removeAttribute("aria-invalid"); });
  consentInput.addEventListener("change", function () { consentInput.removeAttribute("aria-invalid"); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (bouton.disabled) return;
    cacherErreur();

    var plan = planCourant();
    var f = config.forfaits[plan];

    // Forfait avec lien de paiement : on ouvre la page Stripe telle quelle,
    // sans requête et sans rien ajouter à l'adresse.
    if (parLien(f)) {
      if (!consentementDonne()) return;
      var lien = f.liens_paiement[intervalleCourant()];
      if (!lienPaiementPermis(lien)) {
        montrerErreur(MESSAGE_GENERIQUE);
        return;
      }
      occupe(true);
      window.location.href = lien;
      return; // le bouton reste désactivé pendant la redirection
    }

    var sieges = lireSieges();
    if (isNaN(sieges) || sieges < f.sieges_inclus || sieges > config.sieges_max) {
      montrerErreur("Indiquez un nombre d'utilisateurs entre " + f.sieges_inclus + " et " + config.sieges_max
        + ". Au-delà, voyez le forfait 50 utilisateurs ou demandez une soumission.", siegesInput);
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
    if (!consentementDonne()) return;
    if (location.protocol === "file:") {
      montrerErreur("Le paiement ne fonctionne que depuis le site Web, pas depuis un fichier ouvert sur votre ordinateur.");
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
        montrerErreur("Impossible de joindre le service de paiement. Vérifiez votre connexion Internet et réessayez.");
      });
  });

  // Retour depuis Stripe avec le bouton Précédent (page restaurée du cache) :
  // réactiver le bouton et recalculer (les champs restaurés par le
  // navigateur peuvent différer de l'affichage).
  window.addEventListener("pageshow", function (ev) {
    if (ev.persisted) { occupe(false); mettreAJour(true); }
    // Page rechargée : certains navigateurs restaurent le forfait coché après
    // l'exécution de ce fichier.
    else if (planCourant() !== forfaitAffiche) mettreAJour(true);
  });
})();
