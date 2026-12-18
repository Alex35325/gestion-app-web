// Page « Merci » (2026-11-27) : Stripe y renvoie après le paiement
// (merci.html?session_id=cs_...). La licence est créée par le webhook Stripe
// quelques secondes plus tard : on demande à creer-paiement où elle en est,
// de plus en plus espacé (2 s, puis jusqu'à 10 s), pendant 2 minutes au plus.
//
// Contrat (creer-paiement, STRIPE.md § 7) :
//   POST { session_id }  →  { ok: true, ready: bool, license_key?, email_masque?,
//                              refused?, expired?, message?, paid? }
//                         ou { ok: false, message } (400, 403, 404, 500…)
//
// SÉCURITÉ : session_id suffit pour obtenir la clé pendant une heure.
//   - il est retiré de l'adresse dès la lecture (history.replaceState) : il ne
//     reste ni dans l'historique, ni dans un favori, ni dans une capture ;
//   - la page n'envoie jamais de Referer (<meta name="referrer"> dans le <head>) ;
//   - il est gardé dans sessionStorage (propre à cet onglet, effacé à sa
//     fermeture) pour qu'un rechargement de la page fonctionne encore ;
//   - il n'est jamais mis dans un lien ni dans un courriel de soutien.

(function () {
  // 1. Lecture puis effacement immédiat de session_id dans l'adresse.
  var depuisAdresse = "";
  try { depuisAdresse = (new URLSearchParams(location.search).get("session_id") || "").trim(); } catch (e) { /* vieux navigateur */ }
  if (location.search || location.hash) {
    try { history.replaceState(null, "", location.pathname); } catch (e) { /* sans effet */ }
  }

  var URL_PAIEMENT = "https://fquwpdzceuqlxvewacxz.supabase.co/functions/v1/creer-paiement";
  var COURRIEL_SOUTIEN = "mathieuh@ggestionmaa.com";
  var CLE_STOCKAGE = "maa-merci-session";
  var DUREE_MAX_MS = 120000;   // abandon après 2 minutes d'attente
  var DELAI_INITIAL_MS = 2000;
  var DELAI_MAX_MS = 10000;
  var FACTEUR = 1.4;
  var FORMAT_SESSION = /^cs_(test|live)_[A-Za-z0-9]+$/;

  function stocker(id) { try { sessionStorage.setItem(CLE_STOCKAGE, id); } catch (e) { /* stockage bloqué */ } }
  function relire() { try { return sessionStorage.getItem(CLE_STOCKAGE) || ""; } catch (e) { return ""; } }
  function oublier() { try { sessionStorage.removeItem(CLE_STOCKAGE); } catch (e) { /* stockage bloqué */ } }

  var sessionId = "";
  if (FORMAT_SESSION.test(depuisAdresse)) {
    sessionId = depuisAdresse;
    stocker(sessionId);
  } else {
    sessionId = relire();
    if (!FORMAT_SESSION.test(sessionId)) sessionId = "";
  }

  var attente = document.getElementById("etat-attente");
  var pret = document.getElementById("etat-pret");
  var message = document.getElementById("etat-message");
  var etapes = document.getElementById("etapes");
  if (!attente || !pret || !message) return;

  var titre = document.getElementById("merci-titre");
  var lede = document.getElementById("merci-lede");
  var boutonReessayer = document.getElementById("reessayer");
  var lienTarifs = document.getElementById("lien-tarifs");
  var note = document.getElementById("message-note");
  var NOTE_DEFAUT = note.textContent;

  var debut = 0;
  var essai = 0;
  var minuterie = null;
  var enCours = false;

  function montrer(el) {
    [attente, pret, message].forEach(function (x) { x.hidden = x !== el; });
  }
  function entete(t, l) {
    titre.textContent = t;
    lede.textContent = l;
  }

  // Lien « Nous écrire » : objet et corps préremplis, SANS session_id.
  function lienSoutien(objet, corps) {
    document.getElementById("lien-soutien").href = "mailto:" + COURRIEL_SOUTIEN
      + "?subject=" + encodeURIComponent(objet)
      + "&body=" + encodeURIComponent(corps);
  }
  var CORPS_ACHAT = "Bonjour,\r\n\r\n%MOTIF%\r\n\r\nCourriel utilisé lors de l'achat : \r\nDate et heure de l'achat : \r\n\r\nMerci!";

  // options : { titre, texte, reessayer, tarifs, etapes, note, objet, motif, focus }
  function afficherMessage(o) {
    document.getElementById("message-titre").textContent = o.titre;
    document.getElementById("message-texte").textContent = o.texte;
    boutonReessayer.hidden = !o.reessayer;
    lienTarifs.hidden = !o.tarifs;
    note.textContent = o.note === undefined ? NOTE_DEFAUT : o.note;
    note.hidden = !note.textContent;
    if (etapes) etapes.hidden = !o.etapes;
    lienSoutien(o.objet || "Achat MAA Gestion", CORPS_ACHAT.replace("%MOTIF%", o.motif || "J'ai une question au sujet de mon achat MAA Gestion."));
    montrer(message);
    if (o.focus !== false) document.getElementById("message-titre").focus();
  }

  function afficherCle(cle, courrielMasque) {
    document.getElementById("cle-licence").textContent = cle;
    if (courrielMasque) {
      document.querySelectorAll(".js-courriel").forEach(function (el) { el.textContent = courrielMasque; });
      document.getElementById("courriel-achat").hidden = false;
    }
    entete("Merci pour votre achat!", "Votre abonnement à MAA Gestion est actif.");
    if (etapes) etapes.hidden = false;
    montrer(pret);
    document.getElementById("pret-titre").focus();
  }

  function refus(texte) {
    oublier();
    entete("Achat annulé et remboursé", "Aucune licence n'a été créée pour cet achat.");
    afficherMessage({
      titre: "Vente réservée aux entreprises situées au Canada",
      texte: texte || "La vente en ligne est réservée aux entreprises ayant une adresse de facturation au Canada. L'achat a été annulé et le paiement remboursé.",
      tarifs: true,
      etapes: false,
      note: "Vous n'avez rien d'autre à faire. Votre entreprise est au Canada, ou vous souhaitez une entente hors Canada? Écrivez-nous.",
      objet: "Achat refusé - adresse de facturation",
      motif: "Mon achat MAA Gestion a été annulé (adresse de facturation hors Canada)."
    });
  }

  function expire(texte) {
    oublier();
    entete("Merci pour votre achat!", "Votre abonnement à MAA Gestion est enregistré.");
    afficherMessage({
      titre: "La clé n'est plus affichée ici",
      texte: texte || "Pour votre sécurité, la clé n'est plus affichée sur cette page. Pour un nouveau compte, elle se trouve dans le courriel d'invitation. Si vous aviez déjà un compte, écrivez-nous.",
      etapes: true,
      note: "Vérifiez aussi vos courriels indésirables. En nous écrivant, indiquez le courriel utilisé lors de l'achat.",
      objet: "Clé de licence - MAA Gestion",
      motif: "J'ai acheté un abonnement MAA Gestion et j'ai besoin de ma clé de licence."
    });
  }

  function delaiDepasse() {
    afficherMessage({
      titre: "Votre licence prend plus de temps que prévu",
      texte: "Si votre paiement a été accepté, votre licence sera créée : la clé figurera dans le courriel d'invitation (nouveaux comptes) et sur cette page pendant une heure. Vérifiez de nouveau dans quelques instants, ou écrivez-nous.",
      reessayer: true,
      etapes: true,
      objet: "Clé de licence non reçue",
      motif: "J'ai payé un abonnement MAA Gestion, mais la clé de licence ne s'est pas affichée."
    });
  }

  function erreurDefinitive(texteServeur, status) {
    oublier();
    entete("Confirmation d'achat", "");
    var texte = status === 403
      ? "Cette page doit être ouverte sur le site www.ggestionmaa.com."
      : (texteServeur ? texteServeur + " " : "") + "Si vous avez été facturé, écrivez-nous : nous vous enverrons votre clé de licence.";
    afficherMessage({
      titre: "Nous n'avons pas pu retrouver cet achat",
      texte: texte,
      tarifs: true,
      etapes: false,
      objet: "Achat non confirmé - MAA Gestion",
      motif: "J'ai payé un abonnement MAA Gestion, mais la page de confirmation n'a pas retrouvé mon achat."
    });
  }

  function prochain() {
    if (Date.now() - debut >= DUREE_MAX_MS) { delaiDepasse(); return; }
    var delai = Math.min(DELAI_MAX_MS, Math.round(DELAI_INITIAL_MS * Math.pow(FACTEUR, essai)));
    minuterie = setTimeout(verifier, delai);
  }

  function verifier() {
    minuterie = null;
    essai++;
    enCours = true;
    var status = 0;
    fetch(URL_PAIEMENT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
      cache: "no-store",
      referrerPolicy: "no-referrer"
    })
      .then(function (res) {
        status = res.status;
        return res.json().catch(function () { return null; });
      })
      .then(function (data) {
        enCours = false;
        if (data && data.ok === true) {
          if (data.ready && typeof data.license_key === "string" && data.license_key) {
            afficherCle(data.license_key, typeof data.email_masque === "string" ? data.email_masque : "");
            return;
          }
          if (data.refused) { refus(typeof data.message === "string" ? data.message : ""); return; }
          if (data.expired) { expire(typeof data.message === "string" ? data.message : ""); return; }
          prochain(); // pas encore prête
          return;
        }
        // Erreur du serveur : 4xx = définitive (session inconnue, origine
        // refusée…) ; 5xx ou réponse illisible = passagère, on réessaie.
        if (status >= 400 && status < 500) {
          erreurDefinitive(data && typeof data.message === "string" ? data.message : "", status);
          return;
        }
        prochain();
      })
      .catch(function () {
        enCours = false;
        prochain(); // problème réseau passager
      });
  }

  function demarrer() {
    debut = Date.now();
    essai = 0;
    entete("Merci pour votre achat!", "Votre abonnement à MAA Gestion est en cours d'activation.");
    if (etapes) etapes.hidden = false;
    montrer(attente);
    verifier();
  }

  boutonReessayer.addEventListener("click", function () {
    if (minuterie || enCours) return;
    demarrer();
  });

  if (!sessionId) {
    entete("Confirmation d'achat", "");
    afficherMessage({
      titre: "Aucun achat à afficher",
      texte: "Cette page s'affiche juste après un paiement sur la page Tarifs. Si vous venez de payer et que votre courriel n'avait pas encore de compte MAA Gestion, votre clé de licence figure dans le courriel d'invitation. Si vous aviez déjà un compte, écrivez-nous.",
      tarifs: true,
      etapes: false,
      focus: false,
      objet: "Clé de licence - MAA Gestion",
      motif: "J'ai acheté un abonnement MAA Gestion et je n'ai pas reçu ma clé de licence."
    });
    return;
  }

  demarrer();
})();
