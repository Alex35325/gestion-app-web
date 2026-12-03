// Retour du lien de confirmation de courriel (inscription faite dans le
// logiciel MAA Gestion). Supabase vérifie le lien puis renvoie le navigateur
// à l'adresse du site (Site URL = cette page d'accueil) avec le résultat dans
// le fragment de l'adresse :
//   - réussite (flux implicite) : #access_token=…&refresh_token=…&type=signup
//   - lien déjà utilisé ou expiré : #error=access_denied&error_code=otp_expired&…
// Sans ce script, le visiteur arrivait sur l'accueil sans aucune indication
// (un vrai client s'y est perdu, 2026-12-03). On affiche donc un court
// message qui dit quoi faire ensuite, dans le logiciel.
//
// Une erreur peut aussi arriver dans la partie « ?… » de l'adresse
// (?error=…&error_code=…) : elle est lue de la même façon.
//
// Sécurité : on lit SEULEMENT location.hash et location.search. Aucun appel
// réseau, aucun client Supabase, rien n'est conservé ni écrit dans la
// console. Le fragment d'authentification et les clés d'erreur de la requête
// sont effacés tout de suite de la barre d'adresse (history.replaceState),
// comme dans bienvenue.js, pour que les jetons ne restent ni dans
// l'historique, ni dans un signet, ni dans une adresse copiée-collée. Les
// autres paramètres de la requête sont conservés. Le texte affiché est fixe
// (textContent) : rien de l'adresse n'est jamais inséré dans la page.
// Les ancres ordinaires (#soumission, etc.) ne sont pas touchées : le script
// n'agit que si l'un des paramètres d'authentification est présent.

(function () {
  var CLES_ERREUR = ["error", "error_code", "error_description"];

  var brut = location.hash ? location.hash.slice(1) : "";
  var hash = null;
  if (brut && brut.indexOf("=") >= 0) {
    try { hash = new URLSearchParams(brut); } catch (e) { hash = null; }
  }
  var query;
  try { query = new URLSearchParams(location.search); } catch (e) { query = new URLSearchParams(""); }

  function lire(cle) {
    return ((hash && hash.get(cle)) || query.get(cle) || "").toLowerCase();
  }
  function aUneCle(p, cles) {
    return !!p && cles.some(function (c) { return p.has(c); });
  }

  var hashAuth = aUneCle(hash, ["access_token", "refresh_token"].concat(CLES_ERREUR));
  var queryErreur = aUneCle(query, CLES_ERREUR);
  if (!hashAuth && !queryErreur) return; // ancre ordinaire ou rien

  var type = hash ? (hash.get("type") || "").toLowerCase() : "";
  var codeErreur = lire("error_code");
  var erreur = lire("error") || (lire("error_description") ? "inconnue" : "");

  var message = null;
  if (codeErreur === "otp_expired") {
    // Le lien a très probablement déjà servi une fois (le compte est alors
    // confirmé) ou il a dépassé sa durée de validité.
    message = {
      variante: "info",
      titre: "Ce lien a déjà été utilisé ou il est expiré",
      texte: "Si vous avez déjà cliqué dessus une fois, votre compte est confirmé\u00A0: connectez-vous dans le logiciel MAA Gestion. Sinon, demandez un nouveau courriel depuis le logiciel."
    };
  } else if (codeErreur || erreur) {
    // Autre erreur (access_denied sans otp_expired, etc.) : on ne sait pas si
    // le compte est confirmé, donc message prudent, sans rien affirmer.
    message = {
      variante: "info",
      titre: "Ce lien n'est plus valide",
      texte: "Demandez un nouveau courriel depuis le logiciel MAA Gestion."
    };
  } else if (hash && hash.has("access_token") && (type === "signup" || type === "email")) {
    message = {
      variante: "ok",
      titre: "Votre courriel est confirmé",
      texte: "Retournez dans le logiciel MAA Gestion et cliquez sur «\u00A0J'ai confirmé, continuer\u00A0», ou connectez-vous avec votre courriel et votre mot de passe."
    };
  }

  // Nettoyage de l'adresse : le fragment s'il porte un jeton ou une erreur
  // d'authentification (même d'un type que cette page ne traite pas :
  // invitation, récupération…), et les seules clés d'erreur de la requête.
  CLES_ERREUR.forEach(function (c) { query.delete(c); });
  var reste = query.toString();
  var propre = location.pathname + (reste ? "?" + reste : "") + (hashAuth ? "" : location.hash);
  try { history.replaceState(null, "", propre); } catch (e) { /* sans effet */ }
  if (!message) return;

  var main = document.querySelector("main");
  if (!main) return;

  var NS = "http://www.w3.org/2000/svg";
  function icone(traces) {
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    traces.forEach(function (d) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    });
    return svg;
  }
  function el(tag, classe, texte) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte) n.textContent = texte;
    return n;
  }

  // Zone d'annonce créée vide puis remplie : les lecteurs d'écran annoncent
  // un changement dans une région role="status" déjà présente.
  var section = el("div", "auth-notice-wrap");
  var conteneur = el("div", "container");
  var carte = el("div", "auth-notice auth-notice-" + message.variante);
  carte.setAttribute("role", "status");
  conteneur.appendChild(carte);
  section.appendChild(conteneur);
  main.insertBefore(section, main.firstChild);

  var badge = el("div", "feature-icon " + (message.variante === "ok" ? "ic-accent" : "ic-gold"));
  badge.appendChild(message.variante === "ok"
    ? icone(["M20 6L9 17l-5-5"])
    : icone(["M12 22a10 10 0 100-20 10 10 0 000 20z", "M12 16v-4", "M12 8h.01"]));

  var corps = el("div", "auth-notice-body");
  // Titre en <p><strong> et non en <h2> : ce message vient avant le <h1> de
  // la page, et ne doit pas fausser le plan des titres.
  var titre = el("p", "auth-notice-title");
  titre.appendChild(el("strong", null, message.titre));
  corps.appendChild(titre);
  corps.appendChild(el("p", null, message.texte));

  var fermer = el("button", "auth-notice-close");
  fermer.type = "button";
  fermer.setAttribute("aria-label", "Fermer ce message");
  fermer.appendChild(icone(["M6 6l12 12", "M18 6L6 18"]));

  function retirer() {
    var avaitFocus = carte.contains(document.activeElement);
    section.parentNode.removeChild(section);
    // Le focus ne doit pas tomber dans le vide : retour au contenu principal.
    if (avaitFocus) {
      main.setAttribute("tabindex", "-1");
      main.focus({ preventScroll: true });
      main.addEventListener("blur", function () { main.removeAttribute("tabindex"); }, { once: true });
    }
  }
  fermer.addEventListener("click", retirer);
  carte.addEventListener("keydown", function (e) {
    if (e.key === "Escape") retirer();
  });

  setTimeout(function () {
    section.classList.add("is-visible");
    carte.appendChild(badge);
    carte.appendChild(corps);
    carte.appendChild(fermer);
  }, 100);
})();
