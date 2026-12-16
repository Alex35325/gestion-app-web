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

// 2026-12-16 : page aussi offerte en anglais (/en/merci.html) et en espagnol
// (/es/merci.html), selon <html lang>. Seuls les textes affichés changent ;
// les messages du serveur, rédigés en français, ne sont repris qu'en français
// (ailleurs, le texte par défaut de la langue de la page les remplace).
// Stripe revient toujours sur /merci.html (adresse fixée par creer-paiement) ;
// le sélecteur de langue mène ensuite à /en/ ou /es/merci.html, qui relisent
// la même session dans sessionStorage (même onglet).

(function () {
  var LANGUE = (function () {
    var l = (document.documentElement.lang || "fr").slice(0, 2).toLowerCase();
    return l === "en" || l === "es" ? l : "fr";
  })();
  function T(textes) { return LANGUE in textes ? textes[LANGUE] : textes.fr; }
  function duServeur(texte) { return LANGUE === "fr" ? texte : ""; }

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
  var CORPS_ACHAT = T({
    fr: "Bonjour,\r\n\r\n%MOTIF%\r\n\r\nCourriel utilisé lors de l'achat : \r\nDate et heure de l'achat : \r\n\r\nMerci!",
    en: "Hello,\r\n\r\n%MOTIF%\r\n\r\nEmail used for the purchase: \r\nDate and time of the purchase: \r\n\r\nThank you!",
    es: "Hola:\r\n\r\n%MOTIF%\r\n\r\nCorreo electrónico usado en la compra: \r\nFecha y hora de la compra: \r\n\r\n¡Gracias!"
  });

  // options : { titre, texte, reessayer, tarifs, etapes, note, objet, motif, focus }
  function afficherMessage(o) {
    document.getElementById("message-titre").textContent = o.titre;
    document.getElementById("message-texte").textContent = o.texte;
    boutonReessayer.hidden = !o.reessayer;
    lienTarifs.hidden = !o.tarifs;
    note.textContent = o.note === undefined ? NOTE_DEFAUT : o.note;
    note.hidden = !note.textContent;
    if (etapes) etapes.hidden = !o.etapes;
    lienSoutien(o.objet || T({ fr: "Achat MAA Gestion", en: "MAA Gestion purchase", es: "Compra de MAA Gestion" }),
      CORPS_ACHAT.replace("%MOTIF%", o.motif || T({
        fr: "J'ai une question au sujet de mon achat MAA Gestion.",
        en: "I have a question about my MAA Gestion purchase.",
        es: "Tengo una pregunta sobre mi compra de MAA Gestion."
      })));
    montrer(message);
    if (o.focus !== false) document.getElementById("message-titre").focus();
  }

  function afficherCle(cle, courrielMasque) {
    document.getElementById("cle-licence").textContent = cle;
    if (courrielMasque) {
      document.querySelectorAll(".js-courriel").forEach(function (el) { el.textContent = courrielMasque; });
      document.getElementById("courriel-achat").hidden = false;
    }
    entete(T({ fr: "Merci pour votre achat!", en: "Thank you for your purchase!", es: "¡Gracias por su compra!" }),
      T({ fr: "Votre abonnement à MAA Gestion est actif.", en: "Your MAA Gestion subscription is active.", es: "Su suscripción a MAA Gestion está activa." }));
    if (etapes) etapes.hidden = false;
    montrer(pret);
    document.getElementById("pret-titre").focus();
  }

  function refus(texte) {
    oublier();
    entete(T({ fr: "Achat annulé et remboursé", en: "Purchase cancelled and refunded", es: "Compra anulada y reembolsada" }),
      T({ fr: "Aucune licence n'a été créée pour cet achat.", en: "No license was created for this purchase.", es: "No se creó ninguna licencia para esta compra." }));
    afficherMessage({
      titre: T({
        fr: "Vente réservée aux entreprises situées au Canada",
        en: "Sales restricted to businesses located in Canada",
        es: "Venta reservada a empresas ubicadas en Canadá"
      }),
      texte: duServeur(texte) || T({
        fr: "La vente en ligne est réservée aux entreprises ayant une adresse de facturation au Canada. L'achat a été annulé et le paiement remboursé.",
        en: "Online sales are restricted to businesses with a billing address in Canada. The purchase was cancelled and the payment refunded.",
        es: "La venta en línea está reservada a las empresas con una dirección de facturación en Canadá. La compra se anuló y el pago se reembolsó."
      }),
      tarifs: true,
      etapes: false,
      note: T({
        fr: "Vous n'avez rien d'autre à faire. Votre entreprise est au Canada, ou vous souhaitez une entente hors Canada? Écrivez-nous.",
        en: "You have nothing else to do. Is your business in Canada, or would you like an agreement outside Canada? Write to us.",
        es: "No tiene que hacer nada más. ¿Su empresa está en Canadá, o desea un acuerdo fuera de Canadá? Escríbanos."
      }),
      objet: T({ fr: "Achat refusé - adresse de facturation", en: "Purchase refused - billing address", es: "Compra rechazada - dirección de facturación" }),
      motif: T({
        fr: "Mon achat MAA Gestion a été annulé (adresse de facturation hors Canada).",
        en: "My MAA Gestion purchase was cancelled (billing address outside Canada).",
        es: "Mi compra de MAA Gestion fue anulada (dirección de facturación fuera de Canadá)."
      })
    });
  }

  function expire(texte) {
    oublier();
    entete(T({ fr: "Merci pour votre achat!", en: "Thank you for your purchase!", es: "¡Gracias por su compra!" }),
      T({ fr: "Votre abonnement à MAA Gestion est enregistré.", en: "Your MAA Gestion subscription is recorded.", es: "Su suscripción a MAA Gestion está registrada." }));
    afficherMessage({
      titre: T({ fr: "La clé n'est plus affichée ici", en: "The key is no longer shown here", es: "La clave ya no se muestra aquí" }),
      texte: duServeur(texte) || T({
        fr: "Pour votre sécurité, la clé n'est plus affichée sur cette page. Pour un nouveau compte, elle se trouve dans le courriel d'invitation; sinon, écrivez-nous.",
        en: "For your security, the key is no longer shown on this page. For a new account, it is in the invitation email; otherwise, write to us.",
        es: "Por su seguridad, la clave ya no se muestra en esta página. Para una cuenta nueva, se encuentra en el correo de invitación; de lo contrario, escríbanos."
      }),
      etapes: true,
      note: T({
        fr: "Vérifiez aussi vos courriels indésirables. En nous écrivant, indiquez le courriel utilisé lors de l'achat.",
        en: "Also check your junk mail. When writing to us, include the email used for the purchase.",
        es: "Revise también su correo no deseado. Al escribirnos, indique el correo electrónico usado en la compra."
      }),
      objet: T({ fr: "Clé de licence - MAA Gestion", en: "License key - MAA Gestion", es: "Clave de licencia - MAA Gestion" }),
      motif: T({
        fr: "J'ai acheté un abonnement MAA Gestion et j'ai besoin de ma clé de licence.",
        en: "I bought an MAA Gestion subscription and I need my license key.",
        es: "Compré una suscripción a MAA Gestion y necesito mi clave de licencia."
      })
    });
  }

  function delaiDepasse() {
    afficherMessage({
      titre: T({
        fr: "Votre licence prend plus de temps que prévu",
        en: "Your license is taking longer than expected",
        es: "Su licencia está tardando más de lo previsto"
      }),
      texte: T({
        fr: "Si votre paiement a été accepté, votre licence sera créée : la clé figurera dans le courriel d'invitation (nouveaux comptes) et sur cette page pendant une heure. Vérifiez de nouveau dans quelques instants, ou écrivez-nous.",
        en: "If your payment was accepted, your license will be created: the key will appear in the invitation email (new accounts) and on this page for one hour. Check again in a few moments, or write to us.",
        es: "Si su pago fue aceptado, su licencia se creará: la clave figurará en el correo de invitación (cuentas nuevas) y en esta página durante una hora. Vuelva a verificar en unos instantes, o escríbanos."
      }),
      reessayer: true,
      etapes: true,
      objet: T({ fr: "Clé de licence non reçue", en: "License key not received", es: "Clave de licencia no recibida" }),
      motif: T({
        fr: "J'ai payé un abonnement MAA Gestion, mais la clé de licence ne s'est pas affichée.",
        en: "I paid for an MAA Gestion subscription, but the license key was not displayed.",
        es: "Pagué una suscripción a MAA Gestion, pero la clave de licencia no se mostró."
      })
    });
  }

  function erreurDefinitive(texteServeur, status) {
    oublier();
    entete(T({ fr: "Confirmation d'achat", en: "Purchase confirmation", es: "Confirmación de compra" }), "");
    texteServeur = duServeur(texteServeur);
    var texte = status === 403
      ? T({
        fr: "Cette page doit être ouverte sur le site www.ggestionmaa.com.",
        en: "This page must be opened on the www.ggestionmaa.com website.",
        es: "Esta página debe abrirse en el sitio www.ggestionmaa.com."
      })
      : (texteServeur ? texteServeur + " " : "") + T({
        fr: "Si vous avez été facturé, écrivez-nous : nous vous enverrons votre clé de licence.",
        en: "If you were charged, write to us: we will send you your license key.",
        es: "Si se le cobró, escríbanos: le enviaremos su clave de licencia."
      });
    afficherMessage({
      titre: T({
        fr: "Nous n'avons pas pu retrouver cet achat",
        en: "We could not find this purchase",
        es: "No pudimos encontrar esta compra"
      }),
      texte: texte,
      tarifs: true,
      etapes: false,
      objet: T({ fr: "Achat non confirmé - MAA Gestion", en: "Purchase not confirmed - MAA Gestion", es: "Compra no confirmada - MAA Gestion" }),
      motif: T({
        fr: "J'ai payé un abonnement MAA Gestion, mais la page de confirmation n'a pas retrouvé mon achat.",
        en: "I paid for an MAA Gestion subscription, but the confirmation page did not find my purchase.",
        es: "Pagué una suscripción a MAA Gestion, pero la página de confirmación no encontró mi compra."
      })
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
    entete(T({ fr: "Merci pour votre achat!", en: "Thank you for your purchase!", es: "¡Gracias por su compra!" }),
      T({
        fr: "Votre abonnement à MAA Gestion est en cours d'activation.",
        en: "Your MAA Gestion subscription is being activated.",
        es: "Su suscripción a MAA Gestion se está activando."
      }));
    if (etapes) etapes.hidden = false;
    montrer(attente);
    verifier();
  }

  boutonReessayer.addEventListener("click", function () {
    if (minuterie || enCours) return;
    demarrer();
  });

  if (!sessionId) {
    entete(T({ fr: "Confirmation d'achat", en: "Purchase confirmation", es: "Confirmación de compra" }), "");
    afficherMessage({
      titre: T({ fr: "Aucun achat à afficher", en: "No purchase to display", es: "Ninguna compra para mostrar" }),
      texte: T({
        fr: "Cette page s'affiche juste après un paiement sur la page Tarifs. Si vous venez de payer et que votre courriel n'avait pas encore de compte MAA Gestion, votre clé de licence figure dans le courriel d'invitation; sinon, écrivez-nous.",
        en: "This page appears right after a payment on the Pricing page. If you just paid and your email did not yet have an MAA Gestion account, your license key is in the invitation email; otherwise, write to us.",
        es: "Esta página aparece justo después de un pago en la página Precios. Si acaba de pagar y su correo aún no tenía una cuenta de MAA Gestion, su clave de licencia figura en el correo de invitación; de lo contrario, escríbanos."
      }),
      tarifs: true,
      etapes: false,
      focus: false,
      objet: T({ fr: "Clé de licence - MAA Gestion", en: "License key - MAA Gestion", es: "Clave de licencia - MAA Gestion" }),
      motif: T({
        fr: "J'ai acheté un abonnement MAA Gestion et je n'ai pas reçu ma clé de licence.",
        en: "I bought an MAA Gestion subscription and did not receive my license key.",
        es: "Compré una suscripción a MAA Gestion y no recibí mi clave de licencia."
      })
    });
    return;
  }

  demarrer();
})();
