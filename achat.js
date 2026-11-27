// Page Tarifs : achat en ligne (Stripe Checkout), 2026-11-27.
//
// Les réglages (prix affiché, utilisateurs inclus, adresse de la fonction,
// forfait, intervalle) sont dans le bloc JSON « config-vente » du <head> de
// tarifs.html : c'est le SEUL endroit à modifier.
//
// Le site n'envoie qu'un nom de forfait, un intervalle et le courriel : le
// montant facturé vient du serveur (secret STRIPE_PRICES de la fonction
// creer-paiement), jamais de cette page. Le nombre d'utilisateurs n'est pas
// envoyé : la fonction compte alors les « sieges_inclus » du forfait.
// Réponse de creer-paiement : { ok: true, url } (page de paiement Stripe) ou
// { ok: false, message } (message déjà rédigé en français).

(function () {
  var COURRIEL_SOUTIEN = "mathieuh@ggestionmaa.com";

  var form = document.getElementById("achat-form");
  if (!form) return;

  var emailInput = document.getElementById("a-email");
  var consentInput = document.getElementById("a-consent");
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
  }
  function occupe(oui) {
    bouton.disabled = oui;
    bouton.textContent = oui ? "Ouverture de la page de paiement…" : texteBouton;
  }

  // Lecture des réglages.
  var config = null;
  try {
    config = JSON.parse(document.getElementById("config-vente").textContent);
  } catch (e) {
    config = null;
  }
  var configOk = !!(config
    && typeof config.prix_affiche === "string"
    && typeof config.utilisateurs_inclus === "string"
    && typeof config.url_paiement === "string" && /^https:\/\//.test(config.url_paiement)
    && typeof config.forfait === "string" && config.forfait
    && (config.intervalle === "mois" || config.intervalle === "annee"));

  if (!configOk) {
    // Réglages illisibles (virgule ou guillemet oublié) : on n'affiche pas
    // un prix faux et on bloque l'achat.
    bouton.disabled = true;
    montrerErreur("L'achat en ligne est momentanément indisponible. Écrivez-nous à " + COURRIEL_SOUTIEN + ".");
    return;
  }

  document.querySelectorAll("[data-config]").forEach(function (el) {
    var cle = el.getAttribute("data-config");
    if (typeof config[cle] === "string") el.textContent = config[cle];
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
    return "La page de paiement n'a pas pu être ouverte. Réessayez dans quelques minutes ou écrivez-nous à " + COURRIEL_SOUTIEN + ".";
  }

  emailInput.addEventListener("input", function () { emailInput.removeAttribute("aria-invalid"); });
  consentInput.addEventListener("change", function () { consentInput.removeAttribute("aria-invalid"); });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (bouton.disabled) return;
    cacherErreur();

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
        plan: config.forfait,
        interval: config.intervalle,
        email: email
      })
    })
      .then(function (res) {
        status = res.status;
        return res.json().catch(function () { return null; });
      })
      .then(function (data) {
        if (data && data.ok && typeof data.url === "string" && /^https:\/\//.test(data.url)) {
          window.location.href = data.url;
          return; // le bouton reste désactivé pendant la redirection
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
  // réactiver le bouton.
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) occupe(false); });
})();
