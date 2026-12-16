// Langue de la page (2026-12-16) : pages françaises à la racine, copies
// anglaises dans /en/ et espagnoles dans /es/, chacune avec son <html lang>.
// Seuls les libellés affichés changent de langue : les valeurs envoyées aux
// fonctions serveur restent les mêmes. Petit dictionnaire : T({ fr, en, es }).
var LANGUE = (function () {
  var l = (document.documentElement.lang || "fr").slice(0, 2).toLowerCase();
  return l === "en" || l === "es" ? l : "fr";
})();
function T(textes) { return LANGUE in textes ? textes[LANGUE] : textes.fr; }

// Mouvement réduit demandé par le système : aucune animation déclenchée
// d'ici (le CSS coupe déjà transitions et animations).
var mouvementReduit = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

// Rejoue la petite pulsation de confirmation (.pulse-ok, style.css) sur un
// élément.
function pulserConfirmation(el) {
  if (!el || mouvementReduit) return;
  el.classList.remove("pulse-ok");
  void el.offsetWidth; // relance l'animation si elle vient déjà de jouer
  el.classList.add("pulse-ok");
  el.addEventListener("animationend", function fin() {
    el.classList.remove("pulse-ok");
    el.removeEventListener("animationend", fin);
  });
}

// Menu mobile (hamburger) — partagé par toutes les pages du site.
(function () {
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.querySelector("nav.main-nav");
  if (!toggle || !nav) return;

  // Deuxième icône (croix) superposée au hamburger : le CSS fait le fondu
  // enchaîné entre les deux selon aria-expanded.
  var burger = toggle.querySelector("svg");
  if (burger) {
    burger.classList.add("icon-burger");
    burger.setAttribute("aria-hidden", "true");
    toggle.insertAdjacentHTML("beforeend",
      '<svg class="icon-close" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>');
  }

  toggle.addEventListener("click", function () {
    // Le menu grandit à partir du bouton qui l'ouvre (et y retourne).
    // (bord gauche du menu mesuré sans son échelle 0,95 en cours)
    var parent = nav.offsetParent;
    var t = toggle.getBoundingClientRect();
    if (parent) {
      var gauche = parent.getBoundingClientRect().left + nav.offsetLeft;
      nav.style.setProperty("--menu-origin-x", Math.round(t.left + t.width / 2 - gauche) + "px");
    }
    var open = nav.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  nav.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () {
      nav.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    });
  });
})();

// Formulaire de demande de démonstration (contact.html et
// tarifs.html#soumission ; W4, 2026-12-10). Envoyé à la fonction Supabase
// « demande-demo », qui transmet la demande par courriel à notre équipe.
// Aucune clé dans cette page : la fonction n'en demande pas et n'accepte
// que les appels venant du site. Les mêmes règles sont revérifiées par la
// fonction ; celles d'ici ne servent qu'à répondre tout de suite.
// Sans JavaScript, le formulaire reste caché et le lien courriel de
// secours (sous le formulaire) suffit.
(function () {
  var form = document.getElementById("demo-form");
  if (!form) return;
  var ADRESSE = "https://fquwpdzceuqlxvewacxz.supabase.co/functions/v1/demande-demo";
  var COURRIEL = "alexandrepoupart@ggestionmaa.com";
  var erreur = document.getElementById("demo-erreur");
  var merci = document.getElementById("demo-merci");
  var bouton = form.querySelector('button[type="submit"]');
  var texteBouton = bouton.textContent;
  var champs = {
    nom: document.getElementById("d-nom"),
    entreprise: document.getElementById("d-entreprise"),
    courriel: document.getElementById("d-courriel"),
    secteur: document.getElementById("d-secteur"),
    telephone: document.getElementById("d-telephone"),
    utilisateurs: document.getElementById("d-utilisateurs"),
    message: document.getElementById("d-message")
  };
  var MESSAGES = T({
    fr: {
      nom: "Entrez votre nom (2 à 80 caractères).",
      entreprise: "Entrez le nom de votre entreprise (2 à 120 caractères).",
      courriel: "Entrez une adresse courriel valide.",
      secteur: "Choisissez votre secteur dans la liste.",
      telephone: "Le téléphone ne peut contenir que des chiffres, des espaces, le signe + et des tirets (20 caractères au plus).",
      message: "Le message ne doit pas dépasser 1 000 caractères."
    },
    en: {
      nom: "Enter your name (2 to 80 characters).",
      entreprise: "Enter your company name (2 to 120 characters).",
      courriel: "Enter a valid email address.",
      secteur: "Choose your industry from the list.",
      telephone: "The phone number can only contain digits, spaces, the + sign and hyphens (20 characters at most).",
      message: "The message must not exceed 1,000 characters."
    },
    es: {
      nom: "Escriba su nombre (de 2 a 80 caracteres).",
      entreprise: "Escriba el nombre de su empresa (de 2 a 120 caracteres).",
      courriel: "Escriba una dirección de correo electrónico válida.",
      secteur: "Elija su sector en la lista.",
      telephone: "El teléfono solo puede contener dígitos, espacios, el signo + y guiones (20 caracteres como máximo).",
      message: "El mensaje no debe superar los 1000 caracteres."
    }
  });
  // Messages du serveur (rédigés en français) : en anglais ou en espagnol,
  // on affiche notre propre texte, puis celui du serveur en précisant sa langue.
  var ECHEC = T({
    fr: "La demande n'a pas pu être envoyée. Réessayez dans quelques minutes ou écrivez-nous directement.",
    en: "Your request could not be sent. Try again in a few minutes or write to us directly.",
    es: "No se pudo enviar la solicitud. Vuelva a intentarlo en unos minutos o escríbanos directamente."
  });
  var DETAIL_FR = T({ fr: "", en: " Details (in French): ", es: " Detalles (en francés): " });

  form.hidden = false;

  function longueur(v) { return Array.from(v).length; }

  // Premier champ fautif (nom de clé) ou null. Mêmes règles que la fonction.
  function verifier() {
    var nom = champs.nom.value.trim().replace(/\s+/g, " ");
    if (longueur(nom) < 2 || longueur(nom) > 80) return "nom";
    var ent = champs.entreprise.value.trim().replace(/\s+/g, " ");
    if (longueur(ent) < 2 || longueur(ent) > 120) return "entreprise";
    var c = champs.courriel.value.trim();
    if (!c || c.length > 254 || !/^[^\s@<>",;()\[\]\\]+@[^\s@<>",;()\[\]\\]+\.[^\s@<>",;()\[\]\\]{2,}$/.test(c)) return "courriel";
    if (!champs.secteur.value) return "secteur";
    var t = champs.telephone.value.replace(/[().]/g, "").replace(/\s+/g, " ").trim();
    if (t && (t.length > 20 || !/^[0-9 +-]+$/.test(t) || (t.match(/[0-9]/g) || []).length < 7)) return "telephone";
    if (longueur(champs.message.value.trim()) > 1000) return "message";
    return null;
  }

  function effacerErreur() {
    erreur.hidden = true;
    erreur.textContent = "";
    Object.keys(champs).forEach(function (k) { champs[k].removeAttribute("aria-invalid"); });
  }

  // Message d'erreur ; avecCourriel : ajoute le lien courriel de secours.
  function montrerErreur(texte, champ, avecCourriel) {
    erreur.textContent = texte + (avecCourriel ? " " : "");
    if (avecCourriel) {
      var lien = document.createElement("a");
      lien.href = "mailto:" + COURRIEL + "?subject=" + encodeURIComponent(T({
        fr: "Demande de démonstration - MAA Gestion",
        en: "Demo request - MAA Gestion",
        es: "Solicitud de demostración - MAA Gestion"
      }));
      lien.textContent = COURRIEL;
      erreur.appendChild(document.createTextNode(T({ fr: "Courriel : ", en: "Email: ", es: "Correo electrónico: " })));
      erreur.appendChild(lien);
    }
    erreur.hidden = false;
    if (champ && champs[champ]) {
      champs[champ].setAttribute("aria-invalid", "true");
      champs[champ].setAttribute("aria-describedby",
        ((champs[champ].getAttribute("aria-describedby") || "").replace(/\s*demo-erreur/g, "") + " demo-erreur").trim());
      champs[champ].focus();
    }
  }

  function occupe(oui) {
    bouton.disabled = oui;
    bouton.setAttribute("aria-busy", oui ? "true" : "false");
    bouton.textContent = oui ? T({ fr: "Envoi en cours…", en: "Sending…", es: "Enviando…" }) : texteBouton;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    effacerErreur();
    var fautif = verifier();
    if (fautif) { montrerErreur(MESSAGES[fautif], fautif, false); return; }

    var corps = {
      nom: champs.nom.value.trim(),
      entreprise: champs.entreprise.value.trim(),
      courriel: champs.courriel.value.trim(),
      secteur: champs.secteur.value,
      telephone: champs.telephone.value.trim(),
      utilisateurs: champs.utilisateurs.value,
      message: champs.message.value.trim(),
      site_web: form.elements.site_web ? form.elements.site_web.value : ""
    };

    occupe(true);
    var arret = typeof AbortController === "function" ? new AbortController() : null;
    // 35 s : plus long que le délai de la fonction (base, puis 20 s pour
    // l'envoi du courriel). Sinon la page pourrait annoncer un échec alors
    // que la demande est partie, et la personne l'enverrait en double.
    var minuterie = arret ? setTimeout(function () { arret.abort(); }, 35000) : null;
    fetch(ADRESSE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corps),
      credentials: "omit",
      referrerPolicy: "strict-origin-when-cross-origin",
      signal: arret ? arret.signal : undefined
    })
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (json) { return { res: res, json: json }; });
      })
      .then(function (r) {
        if (minuterie) clearTimeout(minuterie);
        if (r.res.ok && r.json && r.json.ok) {
          form.hidden = true;
          merci.hidden = false;
          merci.focus();
          pulserConfirmation(merci);
          return;
        }
        occupe(false);
        var j = r.json || {};
        var champ = typeof j.champ === "string" && champs[j.champ] ? j.champ : null;
        var serveur = typeof j.message === "string" && j.message ? j.message : "";
        var texte;
        if (LANGUE === "fr") texte = serveur || ECHEC;
        else if (champ) texte = MESSAGES[champ] || ECHEC; // même règle, dans la langue de la page
        else texte = ECHEC + (serveur ? DETAIL_FR + serveur : "");
        // Erreur de saisie : on montre le champ. Autre erreur : le courriel de secours.
        montrerErreur(texte, champ, !champ);
      })
      .catch(function () {
        if (minuterie) clearTimeout(minuterie);
        occupe(false);
        montrerErreur(T({
          fr: "La demande n'a pas pu être envoyée (connexion impossible). Réessayez dans quelques minutes ou écrivez-nous directement.",
          en: "Your request could not be sent (no connection). Try again in a few minutes or write to us directly.",
          es: "No se pudo enviar la solicitud (sin conexión). Vuelva a intentarlo en unos minutos o escríbanos directamente."
        }), null, true);
      });
  });
})();

// Affiche le numéro de la dernière version disponible sur la page de
// téléchargement (purement informatif) — le bouton de téléchargement
// lui-même pointe vers une URL stable ("/releases/latest/download/...")
// qui fonctionne même si cet appel échoue (hors ligne, limite de débit de
// l'API GitHub, etc.), donc aucun repli n'est nécessaire ici : on affiche
// simplement rien si ça échoue plutôt que de bloquer le téléchargement.
(function () {
  var el = document.getElementById("latest-version");
  if (!el) return;
  fetch("https://api.github.com/repos/Alex35325/gestion-app-releases/releases/latest")
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (data) {
      if (data && data.tag_name) {
        el.textContent = T({ fr: "Version actuelle : ", en: "Current version: ", es: "Versión actual: " }) + data.tag_name.replace(/^v/i, "v");
        el.classList.add("is-updated"); // fondu d'arrivée (style.css)
      }
    })
    .catch(function () { /* silencieux — le bouton fonctionne sans ça */ });
})();

// Boutons qui ouvrent la messagerie (liens a.btn en mailto:, ex. « Nous
// écrire » de merci.html). Sans messagerie configurée sur l'appareil, le clic
// ne fait rien et la personne croit le bouton brisé : après le clic, un
// message (role="status") donne l'adresse, cliquable, et un bouton « Copier
// l'adresse » (pris en charge par les boutons « Copier » ci-dessous, d'où
// l'ordre). Tout reste dans la page : rien n'est envoyé ailleurs
// (2026-12-12, demandé explicitement). L'adresse est relue au clic, car
// merci.js complète le lien après le chargement. Le lien du message ne
// reprend que « mailto: » + l'adresse : jamais l'objet ni le corps du bouton,
// qui peuvent contenir une référence de paiement. Le message est effacé dès
// que le bouton n'est plus visible ou que son lien change (ex. merci.js passe
// à « Vérifier de nouveau » puis réaffiche un autre état) : un observateur
// léger, actif seulement pendant que le message est affiché.
(function () {
  document.querySelectorAll('a.btn[href^="mailto:"]').forEach(function (btn, i) {
    var bloc = btn.closest(".hero-ctas, .form-actions") || btn;
    var zone = document.createElement("div");
    zone.className = "mailto-secours";
    // Région annoncée présente dès le chargement (vide) : un lecteur d'écran
    // n'annonce pas toujours une région ajoutée en même temps que son texte.
    var texte = document.createElement("p");
    texte.className = "mailto-secours-texte";
    texte.setAttribute("role", "status");
    texte.setAttribute("aria-live", "polite");
    var copie = document.createElement("div");
    copie.className = "mailto-secours-copie";
    copie.hidden = true;
    var bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "btn btn-secondary btn-sm";
    bouton.textContent = T({ fr: "Copier l'adresse", en: "Copy the address", es: "Copiar la dirección" });
    bouton.setAttribute("data-copy-target", "mailto-adresse-" + i);
    bouton.setAttribute("data-copy-status", "mailto-copie-" + i);
    var statut = document.createElement("span");
    statut.className = "form-hint";
    statut.id = "mailto-copie-" + i;
    statut.setAttribute("role", "status");
    copie.appendChild(bouton);
    copie.appendChild(statut);
    zone.appendChild(texte);
    zone.appendChild(copie);
    bloc.insertAdjacentElement("afterend", zone);

    var observateur = null;
    var hrefAuClic = "";

    function effacer() {
      if (observateur) { observateur.disconnect(); observateur = null; }
      texte.textContent = "";
      statut.textContent = "";
      copie.hidden = true;
      zone.classList.remove("is-active");
    }

    // Bouton masqué (lui ou un parent : hidden, display:none) ou lien modifié :
    // le message ne correspond plus à ce qui est affiché.
    function verifier() {
      if (!btn.isConnected || btn.getClientRects().length === 0
          || (btn.getAttribute("href") || "") !== hrefAuClic) {
        effacer();
      }
    }

    btn.addEventListener("click", function () {
      var href = btn.getAttribute("href") || "";
      var brut = href.slice(7).split("?")[0];
      var adresse = "";
      try { adresse = decodeURIComponent(brut).trim(); } catch (e) { return; }
      if (!adresse) return;
      effacer();
      var lien = document.createElement("a");
      lien.href = "mailto:" + brut.trim();
      lien.id = "mailto-adresse-" + i;
      lien.textContent = adresse;
      texte.textContent = T({
        fr: "Votre messagerie devrait s'ouvrir avec votre demande. Si rien ne s'ouvre, écrivez-nous directement à ",
        en: "Your email app should open with your request. If nothing opens, write to us directly at ",
        es: "Su aplicación de correo debería abrirse con su solicitud. Si no se abre nada, escríbanos directamente a "
      });
      texte.appendChild(lien);
      texte.appendChild(document.createTextNode("."));
      statut.textContent = "";
      copie.hidden = false;
      zone.classList.add("is-active");
      hrefAuClic = href;
      if (window.MutationObserver) {
        observateur = new MutationObserver(verifier);
        observateur.observe(document.body, {
          attributes: true,
          attributeFilter: ["hidden", "class", "style", "href"],
          subtree: true
        });
      }
    });
  });
})();

// Boutons « Copier » (pages Merci et Bienvenue) : <button data-copy-target="id"
// data-copy-status="id">. Sans accès au presse-papiers, le texte est
// sélectionné pour un Ctrl+C manuel.
(function () {
  document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var cible = document.getElementById(btn.getAttribute("data-copy-target"));
      var statut = document.getElementById(btn.getAttribute("data-copy-status"));
      if (!cible) return;
      function dire(t) { if (statut) statut.textContent = t; }
      function manuel() {
        var range = document.createRange();
        range.selectNodeContents(cible);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        dire(T({
          fr: "Copie automatique impossible : le texte est sélectionné, faites Ctrl+C.",
          en: "Automatic copy isn't possible: the text is selected, press Ctrl+C.",
          es: "No se puede copiar automáticamente: el texto está seleccionado, pulse Ctrl+C."
        }));
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(cible.textContent).then(function () {
          dire(T({ fr: "Copié dans le presse-papiers.", en: "Copied to the clipboard.", es: "Copiado en el portapapeles." }));
          pulserConfirmation(btn);
        }, manuel);
      } else {
        manuel();
      }
    });
  });
})();

// Pastille de la page active dans le menu (bureau) : un élément à part,
// placé sous le lien actif, pour que seule la pastille — pas le texte —
// glisse d'un lien à l'autre lors du changement de page (View Transitions,
// voir style.css). Sans JavaScript, le fond de .is-active reste affiché.
(function () {
  var nav = document.querySelector("nav.main-nav");
  var actif = nav && nav.querySelector("a.nav-link.is-active");
  if (!actif) return;
  var pastille = document.createElement("span");
  pastille.className = "nav-indicator";
  pastille.setAttribute("aria-hidden", "true");
  nav.appendChild(pastille);
  nav.classList.add("has-indicator");
  function placer() {
    pastille.style.width = actif.offsetWidth + "px";
    pastille.style.height = actif.offsetHeight + "px";
    pastille.style.transform = "translate(" + actif.offsetLeft + "px, " + actif.offsetTop + "px)";
  }
  placer();
  window.addEventListener("resize", placer);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placer);
})();

// Apparition au défilement : cartes, étapes et titres de section montent
// doucement en place, transparents et flous → nets (style.css, « Mouvement »).
// Hors grille, les éléments d'un même groupe partent à 30 ms d'écart. Dans
// une grille (.feature-grid, .pillars, .steps, .price-factors, .offer-plans),
// chaque carte reçoit son rang --i d'après sa place réelle — gauche → droite,
// rangée par rangée — et part à --stagger-cascade de la précédente, après le
// titre de section s'il apparaît en même temps ; une grille est en place en
// moins d'une seconde.
// Seuls les éléments encore SOUS l'écran au chargement sont masqués, et
// seulement ici : sans JavaScript (ou sans IntersectionObserver), tout le
// contenu reste visible. Rien sur les pages légales.
(function () {
  if (mouvementReduit || !("IntersectionObserver" in window)) return;
  if (document.querySelector("main.legal")) return;
  var GRILLES = ".feature-grid, .pillars, .steps, .price-factors, .offer-plans";
  var cibles = document.querySelectorAll(
    "main .section-head, main .pillar, main .feature-card, main .step, main .module, " +
    "main .factor, main .note-card, main .contact-card, main .cta-band, main .checklist li, " +
    "main .download-card, main .badge-list, main .plan-option"
  );
  var hauteur = window.innerHeight || document.documentElement.clientHeight;
  var DECALAGE_MAX = 8; // au-delà, les suivants partent avec le 8e
  var RANG_MAX = 9;     // grille : 9 × 60 ms + 420 ms ≈ 1 s au plus

  function dansGrille(el) {
    var parent = el.parentElement;
    return !!(parent && parent.matches && parent.matches(GRILLES));
  }

  // Rang de chaque enfant d'une grille selon sa position à l'écran
  // (offsetTop/offsetLeft : insensibles aux transformations en cours).
  function rangsDeGrille(grille) {
    var enfants = Array.prototype.slice.call(grille.children);
    var hauts = [], gauches = [];
    enfants.forEach(function (c) {
      var h = c.offsetTop, g = c.offsetLeft;
      if (hauts.indexOf(h) < 0) hauts.push(h);
      if (gauches.indexOf(g) < 0) gauches.push(g);
    });
    function croissant(a, b) { return a - b; }
    hauts.sort(croissant);
    gauches.sort(croissant);
    var rangs = new Map();
    enfants.forEach(function (c) {
      rangs.set(c, hauts.indexOf(c.offsetTop) * gauches.length + gauches.indexOf(c.offsetLeft));
    });
    return rangs;
  }

  function terminer(el) {
    // Retour à l'état de repos : plus de filtre, de will-change ni de délai.
    el.classList.remove("reveal-pending", "reveal-in");
    el.style.removeProperty("--reveal-delay");
    el.style.removeProperty("--i");
  }

  function lancer(el, delai) {
    el.style.setProperty("--reveal-delay", delai);
    el.classList.add("reveal-in");
    void el.offsetWidth; // fixe l'état de départ avant de lancer la transition
    el.classList.remove("reveal-pending");
    // Retire les classes une fois l'apparition finie : les transitions
    // propres à l'élément (survol des cartes) redeviennent immédiates.
    var fait = false;
    function fin(e) {
      if (e && (e.target !== el || e.propertyName !== "opacity")) return;
      if (fait) return;
      fait = true;
      el.removeEventListener("transitionend", fin);
      terminer(el);
    }
    el.addEventListener("transitionend", fin);
    setTimeout(fin, 1600); // filet : transition interrompue ou absente
  }

  var observateur = new IntersectionObserver(function (entrees) {
    var visibles = [];
    entrees.forEach(function (e) {
      if (!e.isIntersecting) return;
      observateur.unobserve(e.target);
      visibles.push(e.target);
    });
    if (!visibles.length) return;

    var horsGrille = visibles.filter(function (el) { return !dansGrille(el); });
    var avance = horsGrille.length ? 1 : 0; // les cartes suivent le titre
    horsGrille.forEach(function (el, rang) {
      lancer(el, "calc(var(--stagger) * " + Math.min(rang, DECALAGE_MAX) + ")");
    });

    // Cartes de grille : rang relatif à la première carte de ce lot.
    var parGrille = new Map();
    visibles.forEach(function (el) {
      if (!dansGrille(el)) return;
      var g = el.parentElement;
      if (!parGrille.has(g)) parGrille.set(g, []);
      parGrille.get(g).push(el);
    });
    parGrille.forEach(function (cartes, grille) {
      var rangs = rangsDeGrille(grille);
      var base = Infinity;
      cartes.forEach(function (c) { base = Math.min(base, rangs.get(c)); });
      cartes.forEach(function (c) {
        var i = Math.min(rangs.get(c) - base + avance, RANG_MAX);
        c.style.setProperty("--i", i);
        lancer(c, "calc(var(--stagger-cascade) * var(--i))");
      });
    });
  }, { rootMargin: "0px 0px -8% 0px" });

  Array.prototype.forEach.call(cibles, function (el) {
    if (el.getBoundingClientRect().top < hauteur) return; // déjà visible : on n'y touche pas
    el.classList.add("reveal-pending");
    observateur.observe(el);
  });
})();

// Compteurs du héros : les montants des cartes Revenus / Dépenses / Marge et
// le pourcentage de l'anneau comptent de 0 à leur valeur en --dur-count,
// en ralentissant à la fin (même courbe que --ease-out), au moment où leur
// carte apparaît (cascade CSS) ; l'anneau se remplit en même temps.
// La valeur finale est déjà dans le HTML : sans JavaScript ou en mouvement
// réduit, rien ne bouge. Format conservé (« 48 210 $ », espaces fines
// insécables). L'illustration est une image (role="img") : les nœuds animés
// sont en plus masqués aux lecteurs d'écran.
// Filets de sécurité : page ouverte en arrière-plan (document.hidden) →
// valeur finale tout de suite ; et un minuteur pose la valeur finale exacte
// si le comptage n'a pas fini à temps (requestAnimationFrame suspendu).
(function () {
  if (mouvementReduit || !window.requestAnimationFrame || document.hidden) return;
  var noeuds = document.querySelectorAll(".tdb-kpi-v, .tdb-ring-label b");
  if (!noeuds.length) return;

  function enMs(v) {
    v = String(v || "").trim();
    var n = parseFloat(v);
    if (isNaN(n)) return 0;
    return /ms$/.test(v) ? n : n * 1000;
  }
  var duree = enMs(getComputedStyle(document.documentElement).getPropertyValue("--dur-count")) || 1100;

  // cubic-bezier(0.22, 1, 0.36, 1) (--ease-out) = « ease-out quint ».
  function adoucir(t) { return 1 - Math.pow(1 - t, 5); }

  // Moment (horloge des animations) où la carte du nœud commence à entrer.
  function debutDe(carte) {
    var anims = carte.getAnimations ? carte.getAnimations() : [];
    for (var k = 0; k < anims.length; k++) {
      var a = anims[k];
      if (a.animationName !== "tdb-in") continue;
      return a.ready.then(function () {
        var t = a.startTime;
        if (t == null) return performance.now();
        return t + (a.effect.getTiming().delay || 0);
      });
    }
    var delai = enMs(getComputedStyle(carte).animationDelay.split(",")[0]);
    return Promise.resolve(performance.now() + delai);
  }

  function preparer(el) {
    var finale = el.textContent;
    // Séparateur des milliers : espace (fr, es) ou virgule (en : « $48,210 »).
    var m = finale.match(/\d[\d\s  ,]*/);
    if (!m) return;
    var chiffres = m[0].replace(/\D/g, "");
    var valeur = parseInt(chiffres, 10);
    if (!valeur) return;
    var sep = (m[0].match(/[\s  ,]/) || [" "])[0];
    var avant = finale.slice(0, m.index);
    var apres = finale.slice(m.index + m[0].replace(/[\s  ,]+$/, "").length);
    function ecrire(n) {
      var txt = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
      el.textContent = avant + txt + apres;
    }
    el.setAttribute("aria-hidden", "true");
    var fini = false;
    function terminer() {
      if (fini) return;
      fini = true;
      el.textContent = finale;
      el.classList.remove("tdb-counting");
      el.style.removeProperty("min-width");
    }
    ecrire(0);
    var carte = el.closest(".tdb-kpi, .tdb-card") || el;
    // Délai de la carte (cascade) + durée du comptage + 2 s de marge.
    var delaiCarte = enMs(getComputedStyle(carte).animationDelay.split(",")[0]);
    setTimeout(terminer, delaiCarte + duree + 2000);
    var pret = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    Promise.all([debutDe(carte), pret]).then(function (r) {
      if (fini) return;
      var t0 = r[0];
      // Largeur figée sur la valeur finale (police chargée) : rien ne bouge
      // autour pendant le comptage.
      el.textContent = finale;
      var largeur = el.getBoundingClientRect().width;
      ecrire(0);
      el.style.minWidth = largeur + "px";
      el.classList.add("tdb-counting");
      function image(maintenant) {
        if (fini) return;
        var t = Math.min(Math.max((maintenant - t0) / duree, 0), 1);
        if (t >= 1) {
          terminer();
          return;
        }
        ecrire(Math.round(valeur * adoucir(t)));
        requestAnimationFrame(image);
      }
      requestAnimationFrame(image);
    }, terminer);
  }
  Array.prototype.forEach.call(noeuds, preparer);
})();
