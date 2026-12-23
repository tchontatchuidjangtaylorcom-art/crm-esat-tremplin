// Boîte mail du CRM (page « 📬 Boîte mail ») : tous les e-mails envoyés et
// reçus au même endroit, sans quitter le CRM.
//
//  - Reçus : relevés dans la boîte du pôle (IMAP, voir relaverBoiteMail dans
//    mail.js). Un mail dont l'expéditeur correspond à une fiche (adresse
//    principale, secondaire, ou adresse à qui on a écrit) est rangé sur la
//    fiche ; les autres ne sont plus jetés mais gardés « à rattacher »
//    (visibles des administrateurs, qui les relient à une fiche en un clic).
//  - Envoyés : mails des agents et des campagnes, lus sur les fiches.
//  - Un agent ne voit que les mails des fiches qui lui sont visibles, DANS
//    l'espace affiché (voir espaces.js) — un compte qui a accès à OETH et à
//    CEE ne doit jamais voir les deux mélangés selon l'espace choisi en haut
//    du CRM, y compris les mails « à rattacher » de la boîte partagée.
//  - Réponse « Désinscription » (lien mailto des campagnes) : l'adresse est
//    désinscrite automatiquement.
import fs from "fs";
import { nanoid } from "nanoid";
import db from "./db.js";
import { estDesinscritOuDesinscrire } from "./campagnes.js";
import { estImapConfigure, adresseMailPole } from "./mail.js";
import { espaceDe, espaceDeRequete } from "./espaces.js";
import { equipeParId, estManager } from "./equipes.js";
import { cheminImageRecue } from "./piecesJointesMailRecu.js";

// Espace d'un mail « à rattacher » : le sien directement s'il vient d'une
// boîte propre à un espace (domaine CEE dédié, voir espaces.js,
// espaceABoitePropre), sinon celui de l'équipe propriétaire de la boîte où
// il a été relevé (équipes avec leur propre boîte IMAP), sinon l'espace OETH
// — la boîte partagée par défaut (MAIL_USER) est la vraie adresse du pôle
// OETH, jamais une adresse CEE.
function espaceDuMailNonRattache(mail) {
  return mail.espaceId || (mail.equipeId && equipeParId(mail.equipeId)?.espace) || "oeth";
}

// État de la relève IMAP (affiché aux administrateurs dans la Boîte mail) :
// sans ça, une relève non branchée ou en échec ne se voyait nulle part.
export const etatReleve = { derniereTentative: null, derniereReussite: null, derniereErreur: null, recusDepuisDemarrage: 0 };

const PAR_PAGE = 50;
const norm = (a) => String(a || "").trim().toLowerCase();

// Un mail ouvert reste visible dans « Non lus » 24h après sa lecture (il ne
// compte plus dans le badge/total, juste gardé sous les yeux un moment pour
// ne pas le perdre de vue) — voir `dateLu`, posée par POST .../lu.
const GRACE_NON_LUS_MS = 24 * 60 * 60 * 1000;
function dansGraceNonLus(m) {
  return Boolean(m.dateLu) && Date.now() - new Date(m.dateLu).getTime() < GRACE_NON_LUS_MS;
}

// « En attente » (voir POST .../en-attente, équivalent du Snooze Gmail) : un
// mail reporté disparaît de « Reçus »/« Non lus » jusqu'à la date choisie,
// puis y revient tout seul — recalculé à chaque chargement, sans tâche de
// fond ni file à vider.
function estEnAttente(m) {
  return Boolean(m.enAttenteJusqua) && new Date(m.enAttenteJusqua).getTime() > Date.now();
}

function nonRattaches() {
  db.data.mailsNonRattaches = db.data.mailsNonRattaches || [];
  return db.data.mailsNonRattaches;
}

// Un mail « à rattacher » reçu sur la boîte PROPRE de l'équipe d'un manager
// (voir rangerMailRecu, `equipeId`) lui appartient : lui seul doit pouvoir le
// consulter et le rattacher à la bonne fiche de son équipe, jamais celui
// d'une autre équipe ni celui de la boîte partagée du pôle (`equipeId`
// absent, réservé aux administrateurs). Utilisé à la fois par la liste (GET
// /api/boite-mail) et par les actions ci-dessous (lu, rattacher, supprimer).
function appartientAEquipeManager(m, utilisateur) {
  return (
    estManager(utilisateur) &&
    Boolean(m.equipeId) &&
    (m.equipeId === utilisateur.equipeId || Boolean(utilisateur.equipesSupervisees?.includes(m.equipeId)))
  );
}

// Fiche (active, sinon archivée) à laquelle appartient une adresse.
export function trouverFicheExpediteur(adresse) {
  const a = norm(adresse);
  if (!a) return null;
  const correspond = (e) =>
    norm(e.contact?.email) === a ||
    (e.contact?.emailsAlternatifs || []).some((x) => norm(x.email) === a) ||
    (e.emails || []).some((m) => m.direction === "envoye" && (norm(m.a) === a || (m.cc || []).some((c) => norm(c) === a)));
  return db.data.entreprises.find(correspond) || db.data.archives?.find(correspond) || null;
}

// Appelé par la relève pour chaque mail reçu. `equipeId`/`espaceId`/
// `mailEquipe` : boîte (équipe ou espace) d'où provient ce mail (tous
// `null`/`undefined` = boîte partagée par défaut) — voir
// relevePeriodiqueBoiteMail dans index.js, qui relève séparément chaque
// boîte distincte (equipes.js/espaces.js, equipeABoitePropre/espaceABoitePropre).
export function rangerMailRecu(mail, { equipeId = null, espaceId = null, mailEquipe } = {}) {
  etatReleve.recusDepuisDemarrage++;
  // Notifications envoyées par le CRM lui-même à la boîte du pôle (« CRM —
  // Fiche client », « CRM — Rendez-vous client »…) : déjà visibles dans le
  // CRM, on ne les range pas. Piège classique lors d'un test manuel : un
  // message envoyé DEPUIS le webmail de cette boîte VERS elle-même (pour
  // « voir si ça arrive dans le CRM ») a justement `mail.de` égal à l'adresse
  // de cette boîte — il est donc filtré ici comme s'il venait du CRM, et
  // n'apparaît nulle part (ni une fiche, ni « à rattacher »). Un vrai test de
  // réception doit toujours être envoyé depuis une AUTRE adresse. Le log
  // ci-dessous rend ce cas immédiat à repérer dans les logs Render plutôt que
  // de ressembler à un mail disparu.
  if (norm(mail.de) === norm(adresseMailPole(mailEquipe))) {
    console.log(`[boiteMail] Mail ignoré comme « interne » : expéditeur ${mail.de} = adresse de cette boîte (${adresseMailPole(mailEquipe)}). Si c'était un test manuel, renvoyez-le depuis une autre adresse.`);
    return "interne";
  }
  const entree = {
    id: nanoid(),
    direction: "recu",
    de: mail.de,
    nomExpediteur: mail.nomExpediteur || null,
    objet: mail.objet,
    corps: mail.texte,
    html: limiterHtml(mail.html),
    // Images intégrées (captures d'écran collées, logos…) déjà enregistrées
    // sur le disque persistant par enregistrerImagesRecues (voir mail.js,
    // piecesJointesMailRecu.js) — jamais le chemin disque réel ici, voir
    // GET .../piece-jointe/:pieceId plus bas.
    imagesRecues: mail.imagesRecues || [],
    date: mail.date,
    lu: false,
    messageId: mail.messageId,
  };
  // Réponse au lien « Se désinscrire » (mailto) d'une campagne.
  if (/d[ée]sinscri|unsubscribe/i.test(mail.objet || "")) {
    if (estDesinscritOuDesinscrire(mail.de, "réponse « Désinscription »")) entree.desinscription = true;
  }
  const fiche = trouverFicheExpediteur(mail.de);
  if (fiche) {
    fiche.emails = fiche.emails || [];
    if (mail.messageId && fiche.emails.some((m) => m.messageId === mail.messageId)) {
      console.log(`[boiteMail] Mail de ${mail.de} déjà présent (messageId dupliqué) sur la fiche "${fiche.nom}" — ignoré.`);
      return fiche;
    }
    console.log(`[boiteMail] Mail de ${mail.de} rattaché à la fiche "${fiche.nom}" (espace ${espaceDe(fiche)}).`);
    fiche.emails.unshift(entree);
    return fiche;
  }
  // Rattaché à l'équipe ou à l'espace de la boîte reçue (pas de fiche connue
  // de l'expéditeur) — permet, demain, de réserver aux managers de cette
  // équipe le tri de leurs propres mails « à rattacher », et sert dès
  // aujourd'hui à ranger le mail dans le bon espace (voir
  // espaceDuMailNonRattache ci-dessus).
  entree.equipeId = equipeId;
  entree.espaceId = espaceId;
  if (mail.messageId && nonRattaches().some((m) => m.messageId === mail.messageId)) {
    console.log(`[boiteMail] Mail de ${mail.de} déjà présent dans « à rattacher » (messageId dupliqué) — ignoré.`);
    return null;
  }
  nonRattaches().unshift(entree);
  console.log(`[boiteMail] Mail de ${mail.de} gardé « à rattacher » (espace ${espaceDuMailNonRattache(entree)}).`);
  // Garde-fou de taille : les 2 000 plus récents.
  if (nonRattaches().length > 2000) nonRattaches().length = 2000;
  return null;
}

// Import ponctuel de l'historique (voir importerHistoriqueBoiteMail dans
// mail.js, déclenché par POST /api/boite-mail/importer-historique) : contrairement
// à rangerMailRecu, un expéditeur/destinataire qui ne correspond à aucune fiche
// connue est ignoré par défaut plutôt que gardé « à rattacher » — des mois
// d'historique non reconnu (spam, notifications, relances d'autres pôles…)
// noieraient sinon cette file. Si `pourUtilisateurId` est fourni (personne
// choisie par l'admin qui déclenche cet import), ces mails non reconnus sont
// quand même gardés « à rattacher », réservés à cette personne (voir
// peutVoirARattacher ci-dessous) plutôt que jetés. Retourne true si le mail a
// été rangé quelque part (fiche ou « à rattacher »).
export function rangerMailHistorique(mail, { pourUtilisateurId } = {}) {
  const adresse = mail.direction === "envoye" ? mail.a : mail.de;
  const fiche = trouverFicheExpediteur(adresse);
  if (!fiche) {
    if (!pourUtilisateurId) return false;
    if (mail.messageId && nonRattaches().some((m) => m.messageId === mail.messageId)) return false;
    nonRattaches().unshift({
      id: nanoid(),
      direction: mail.direction,
      de: mail.de,
      nomExpediteur: mail.nomExpediteur || null,
      a: mail.a || null,
      ...(mail.cc?.length ? { cc: mail.cc } : {}),
      objet: mail.objet,
      corps: mail.texte,
      html: limiterHtml(mail.html),
      imagesRecues: mail.imagesRecues || [],
      date: mail.date,
      lu: mail.direction === "envoye",
      messageId: mail.messageId,
      historique: true,
      pourUtilisateurId,
    });
    if (nonRattaches().length > 2000) nonRattaches().length = 2000;
    return true;
  }
  fiche.emails = fiche.emails || [];
  if (mail.messageId && fiche.emails.some((m) => m.messageId === mail.messageId)) return false;
  const entree =
    mail.direction === "envoye"
      ? {
          id: nanoid(),
          direction: "envoye",
          de: mail.de,
          a: mail.a,
          ...(mail.cc?.length ? { cc: mail.cc } : {}),
          objet: mail.objet,
          corps: mail.texte,
          html: limiterHtml(mail.html),
          date: mail.date,
          lu: true,
          messageId: mail.messageId,
          historique: true,
        }
      : {
          id: nanoid(),
          direction: "recu",
          de: mail.de,
          nomExpediteur: mail.nomExpediteur || null,
          objet: mail.objet,
          corps: mail.texte,
          html: limiterHtml(mail.html),
          imagesRecues: mail.imagesRecues || [],
          date: mail.date,
          lu: true,
          messageId: mail.messageId,
          historique: true,
        };
  fiche.emails.push(entree);
  fiche.emails.sort((a, b) => new Date(b.date) - new Date(a.date));
  return true;
}

// Garde-fou de taille sur le HTML d'origine d'un mail reçu (voir `html`
// ci-dessous) : un mail pathologique (boucle de citations, pièce jointe
// inline en base64 malgré tout…) ne doit jamais faire exploser le fichier de
// la base (lowdb réécrit tout le document à chaque sauvegarde). Largement
// au-dessus de ce qu'un vrai mail transactionnel (MailinBlack, etc.) pèse.
const HTML_MAX = 300_000;
function limiterHtml(html) {
  if (!html || typeof html !== "string") return null;
  return html.length > HTML_MAX ? null : html;
}

// Complète un mail déjà connu (par messageId) qui n'avait pas encore de
// `html` — capté avant l'ajout de ce champ (voir mail.js) — avec celui
// retrouvé en relisant la boîte (voir POST /api/boite-mail/backfill-html,
// déclenché à la main par un admin, qui réutilise importerHistoriqueBoiteMail
// avec CE callback à la place de rangerMailHistorique). Ne range jamais de
// nouveau mail, et n'écrase jamais un html déjà présent.
export function completerHtmlMail(mail) {
  if (!mail.messageId) return false;
  const html = limiterHtml(mail.html);
  if (!html) return false;
  for (const e of db.data.entreprises) {
    const m = (e.emails || []).find((x) => x.messageId === mail.messageId);
    if (m && !m.html) {
      m.html = html;
      return true;
    }
  }
  const m = nonRattaches().find((x) => x.messageId === mail.messageId);
  if (m && !m.html) {
    m.html = html;
    return true;
  }
  return false;
}

function extrait(texte) {
  return String(texte || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

export function enregistrerRoutesBoiteMail(app, { exigerAuth, exigerAdmin, estAdmin, estVisiblePar, ajouterEmailFiche, releverMaintenant }) {
  app.post("/api/boite-mail/relever", exigerAdmin, async (req, res) => {
    if (!estImapConfigure()) return res.status(400).json({ error: "Relève non configurée sur le serveur (MAIL_IMAP_HOST, MAIL_USER, MAIL_PASSWORD)." });
    await releverMaintenant?.();
    res.json({ configuree: true, ...etatReleve });
  });

  // Liste : dossier = tous | recus | envoyes | non_lus | a_rattacher.
  app.get("/api/boite-mail", exigerAuth, (req, res) => {
    // Mode Manager (voir SupervisionContext côté client) : un admin qui
    // consulte "comme si" il était un agent donné doit voir exactement sa
    // boîte mail à lui (dossier à rattacher et bandeau de relève compris),
    // pas la vue globale admin — sinon impossible de reproduire ce qu'un
    // agent/manager voit réellement sans ses identifiants.
    const reelAdmin = estAdmin(req.utilisateur);
    const cible = reelAdmin && req.query.commeAgentId ? db.data.utilisateurs.find((x) => x.id === req.query.commeAgentId) : null;
    const u = cible || req.utilisateur;
    const admin = estAdmin(u);
    const espace = espaceDeRequete(req);
    const dossier = String(req.query.dossier || "recus");
    const q = norm(req.query.q);
    const page = Math.max(1, Number(req.query.page) || 1);
    // « À rattacher » : réservé aux admins, SAUF :
    //  - les mails de l'import historique explicitement réservés à une
    //    personne précise (voir rangerMailHistorique, pourUtilisateurId) —
    //    cette personne voit alors les siens, exactement comme un admin le
    //    ferait pour tous ;
    //  - les mails reçus sur la boîte PROPRE de l'équipe d'un manager (voir
    //    rangerMailRecu, `equipeId`) : lui seul doit pouvoir les rattacher à
    //    la bonne fiche de son équipe, jamais ceux d'une autre équipe ni ceux
    //    de la boîte partagée du pôle (`equipeId` absent) — demande du
    //    fondateur (2026-12-09) : « il doit pouvoir les avoir [...] lorsqu'il
    //    entre à l'intérieur, il va savoir que c'est assigné à telle
    //    personne ».
    const visibleParU = (m) => admin || m.pourUtilisateurId === u.id || appartientAEquipeManager(m, u);
    const peutVoirARattacher = admin || nonRattaches().some(visibleParU);

    let items = [];
    if (dossier === "a_rattacher") {
      if (!peutVoirARattacher) return res.status(403).json({ error: "Réservé aux administrateurs." });
      items = nonRattaches()
        .filter((m) => espaceDuMailNonRattache(m) === espace)
        .filter(visibleParU)
        .map((m) => ({ ...m, aRattacher: true }));
    } else if (dossier === "brouillons") {
      // Un brouillon reste sur sa fiche (visible de toute l'équipe qui voit
      // déjà cette fiche, voir POST .../brouillons) — jamais mélangé aux
      // autres dossiers, seulement listé ici.
      for (const e of db.data.entreprises) {
        if (espaceDe(e) !== espace) continue;
        if (!estVisiblePar(e, u)) continue;
        for (const b of e.brouillons || []) {
          items.push({ ...b, entrepriseId: e.id, entrepriseNom: e.nom, direction: "brouillon", lu: true, date: b.dateMaj, brouillon: true });
        }
      }
    } else {
      for (const e of db.data.entreprises) {
        if (espaceDe(e) !== espace) continue;
        if (!estVisiblePar(e, u)) continue;
        for (const m of e.emails || []) {
          if (dossier === "recus" && (m.direction !== "recu" || estEnAttente(m))) continue;
          if (dossier === "envoyes" && m.direction !== "envoye") continue;
          if (dossier === "non_lus" && !(m.direction === "recu" && (!m.lu || dansGraceNonLus(m)) && !estEnAttente(m))) continue;
          if (dossier === "suivis" && !m.suivi) continue;
          if (dossier === "en_attente" && !estEnAttente(m)) continue;
          items.push({ ...m, entrepriseId: e.id, entrepriseNom: e.nom, dernierAppel: e.suiviRetour?.appels?.[0]?.date || null });
        }
      }
      if (peutVoirARattacher && ["recus", "non_lus", "tous", "suivis", "en_attente"].includes(dossier)) {
        for (const m of nonRattaches()) {
          if (espaceDuMailNonRattache(m) !== espace) continue;
          if (!visibleParU(m)) continue;
          if (dossier === "recus" && (m.direction !== "recu" || estEnAttente(m))) continue;
          if (dossier === "non_lus" && (m.direction !== "recu" || (m.lu && !dansGraceNonLus(m)) || estEnAttente(m))) continue;
          if (dossier === "suivis" && !m.suivi) continue;
          if (dossier === "en_attente" && !estEnAttente(m)) continue;
          items.push({ ...m, aRattacher: true });
        }
      }
    }
    if (q) {
      items = items.filter((m) =>
        [m.de, m.a, m.objet, m.entrepriseNom, m.nomExpediteur, m.corps].some((v) => norm(v).includes(q))
      );
    }
    items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    // Un compteur par dossier (et pas seulement les non-lus) : sert à l'agent
    // à vérifier que ce que montre le CRM correspond bien à ce qu'il attend
    // (ex. « 30 reçus » annoncé ailleurs). Chaque total reprend exactement le
    // même filtre que la liste de ce dossier (voir plus haut) : « Reçus » et
    // « Tout » incluent les mails « à rattacher » visibles par cette personne
    // (comme la liste), « Envoyés » non (l'historique non reconnu n'y est
    // jamais ajouté, voir plus haut).
    let recusFiche = 0,
      envoyesFiche = 0,
      nonLusFiche = 0,
      brouillons = 0,
      suivisFiche = 0,
      enAttenteFiche = 0;
    for (const e of db.data.entreprises) {
      if (espaceDe(e) !== espace) continue;
      if (!estVisiblePar(e, u)) continue;
      for (const m of e.emails || []) {
        if (m.direction === "recu") {
          if (estEnAttente(m)) enAttenteFiche++;
          else {
            recusFiche++;
            if (!m.lu) nonLusFiche++;
          }
        } else if (m.direction === "envoye") {
          envoyesFiche++;
        }
        if (m.suivi) suivisFiche++;
      }
      brouillons += (e.brouillons || []).length;
    }
    const aRattacherVisibles = peutVoirARattacher
      ? nonRattaches().filter((m) => espaceDuMailNonRattache(m) === espace && visibleParU(m))
      : [];
    // « Reçus »/« Non lus » (y compris leur compteur) n'incluent que des mails
    // reçus — un mail envoyé réservé à une personne (voir rangerMailHistorique,
    // pourUtilisateurId) reste dans « à rattacher »/« Tout », jamais mélangé à
    // sa boîte de réception (même filtre que la liste ci-dessus).
    // « En attente » reste comme avant (toute direction, voir la liste
    // ci-dessus qui ne filtre pas non plus sur la direction pour ce dossier).
    const aRattacherEnAttente = aRattacherVisibles.filter(estEnAttente).length;
    const aRattacherActifs = aRattacherVisibles.filter((m) => m.direction === "recu" && !estEnAttente(m));
    const aRattacherNonLus = aRattacherActifs.filter((m) => !m.lu).length;
    const aRattacherSuivis = aRattacherVisibles.filter((m) => m.suivi).length;

    const compteurs = {
      nonLus: nonLusFiche + aRattacherNonLus,
      recus: recusFiche + aRattacherActifs.length,
      envoyes: envoyesFiche,
      tous: recusFiche + envoyesFiche + enAttenteFiche + aRattacherVisibles.length,
      aRattacher: aRattacherVisibles.length,
      brouillons,
      suivis: suivisFiche + aRattacherSuivis,
      enAttente: enAttenteFiche + aRattacherEnAttente,
    };

    res.json({
      releve: admin ? { configuree: estImapConfigure(), ...etatReleve } : undefined,
      peutVoirARattacher,
      total: items.length,
      page,
      parPage: PAR_PAGE,
      compteurs,
      items: items.slice((page - 1) * PAR_PAGE, page * PAR_PAGE).map((m) => ({
        id: m.id,
        direction: m.direction,
        de: m.de,
        nomExpediteur: m.nomExpediteur || null,
        a: m.a || null,
        cc: m.cc || [],
        objet: m.objet,
        extrait: extrait(m.corps),
        corps: m.corps,
        // HTML d'origine du mail reçu, quand il existe (voir limiterHtml) —
        // affiché à la place du texte aplati côté CRM (voir Lecture,
        // BoiteMail.jsx) pour un rendu fidèle (logo, boutons…).
        html: m.html || null,
        // Images intégrées déjà enregistrées (voir piecesJointesMailRecu.js) —
        // jamais le chemin disque réel, seulement de quoi afficher/retrouver
        // chaque image via GET .../piece-jointe/:pieceId ci-dessus.
        imagesRecues: (m.imagesRecues || []).map((p) => ({ id: p.id, nomOriginal: p.nomOriginal, taille: p.taille, type: p.type })),
        date: m.date,
        lu: m.direction === "envoye" ? true : Boolean(m.lu),
        campagne: Boolean(m.campagneId),
        desinscription: Boolean(m.desinscription),
        entrepriseId: m.entrepriseId || null,
        entrepriseNom: m.entrepriseNom || null,
        dernierAppel: m.dernierAppel || null,
        aRattacher: Boolean(m.aRattacher),
        suivi: Boolean(m.suivi),
        enAttenteJusqua: estEnAttente(m) ? m.enAttenteJusqua : null,
        // Brouillon (voir dossier "brouillons" ci-dessus) : champs nécessaires
        // pour rouvrir « Nouveau message » pré-rempli exactement comme laissé.
        brouillon: Boolean(m.brouillon),
        formatOfficiel: Boolean(m.formatOfficiel),
        joindrePdf: Boolean(m.joindrePdf),
        depuis: m.depuis || "generale",
      })),
    });
  });

  // Un admin peut tout gérer dans « à rattacher » ; une personne non-admin ne
  // peut agir que sur les mails qui lui ont été réservés (voir
  // rangerMailHistorique, pourUtilisateurId) ou, pour un manager, ceux reçus
  // sur la boîte propre de sa propre équipe (voir appartientAEquipeManager).
  const peutGererNonRattache = (m, utilisateur) =>
    estAdmin(utilisateur) || m?.pourUtilisateurId === utilisateur.id || Boolean(m && appartientAEquipeManager(m, utilisateur));

  // Marque un mail lu (fiche visible, ou mail à rattacher autorisé).
  app.post("/api/boite-mail/lu", exigerAuth, async (req, res) => {
    const { entrepriseId, mailId } = req.body;
    if (!entrepriseId) {
      const m = nonRattaches().find((x) => x.id === mailId);
      if (!peutGererNonRattache(m, req.utilisateur)) return res.status(403).json({ error: "Réservé aux administrateurs." });
      if (m) {
        m.lu = true;
        m.dateLu = new Date().toISOString();
      }
    } else {
      const e = db.data.entreprises.find((x) => x.id === entrepriseId);
      if (!e || !estVisiblePar(e, req.utilisateur)) return res.status(404).json({ error: "Fiche introuvable." });
      const m = (e.emails || []).find((x) => x.id === mailId);
      if (m) {
        m.lu = true;
        m.dateLu = new Date().toISOString();
      }
    }
    await db.write();
    res.json({ ok: true });
  });

  // Étoile un mail (dossier « ⭐ Messages suivis », équivalent de Gmail) ou le
  // désétoile — même règle de visibilité qu'au-dessus.
  app.post("/api/boite-mail/suivi", exigerAuth, async (req, res) => {
    const { entrepriseId, mailId, suivi } = req.body;
    let m;
    if (!entrepriseId) {
      m = nonRattaches().find((x) => x.id === mailId);
      if (!peutGererNonRattache(m, req.utilisateur)) return res.status(403).json({ error: "Réservé aux administrateurs." });
    } else {
      const e = db.data.entreprises.find((x) => x.id === entrepriseId);
      if (!e || !estVisiblePar(e, req.utilisateur)) return res.status(404).json({ error: "Fiche introuvable." });
      m = (e.emails || []).find((x) => x.id === mailId);
    }
    if (!m) return res.status(404).json({ error: "Mail introuvable." });
    m.suivi = Boolean(suivi);
    await db.write();
    res.json({ ok: true, suivi: m.suivi });
  });

  // Reporte un mail à plus tard (dossier « ⏳ En attente », équivalent du
  // Snooze Gmail) : disparaît de « Reçus »/« Non lus » jusqu'à la date
  // choisie, puis y revient tout seul (voir estEnAttente ci-dessus, recalculé
  // à chaque chargement). `jusqua` vide annule le report immédiatement.
  app.post("/api/boite-mail/en-attente", exigerAuth, async (req, res) => {
    const { entrepriseId, mailId, jusqua } = req.body;
    if (jusqua && !Number.isFinite(new Date(jusqua).getTime())) return res.status(400).json({ error: "Date invalide." });
    let m;
    if (!entrepriseId) {
      m = nonRattaches().find((x) => x.id === mailId);
      if (!peutGererNonRattache(m, req.utilisateur)) return res.status(403).json({ error: "Réservé aux administrateurs." });
    } else {
      const e = db.data.entreprises.find((x) => x.id === entrepriseId);
      if (!e || !estVisiblePar(e, req.utilisateur)) return res.status(404).json({ error: "Fiche introuvable." });
      m = (e.emails || []).find((x) => x.id === mailId);
    }
    if (!m) return res.status(404).json({ error: "Mail introuvable." });
    m.enAttenteJusqua = jusqua ? new Date(jusqua).toISOString() : null;
    await db.write();
    res.json({ ok: true, enAttenteJusqua: m.enAttenteJusqua });
  });

  // Image intégrée (capture d'écran collée, logo…) d'un mail reçu — voir
  // enregistrerImagesRecues (piecesJointesMailRecu.js). Chargée directement
  // via une balise <img src="..."> côté client (voir Lecture, BoiteMail.jsx) :
  // l'authentification passe par le cookie de session, envoyé automatiquement
  // par le navigateur sur ce type de requête, pas par un en-tête à poser à la
  // main. Même règle de visibilité qu'ailleurs dans la Boîte mail : la fiche
  // doit être visible par l'agent, ou pour un mail encore « à rattacher »,
  // réservé à lui ou à la boîte propre de son équipe (voir
  // peutGererNonRattache ci-dessus).
  app.get("/api/boite-mail/piece-jointe/:pieceId", exigerAuth, (req, res) => {
    const { mailId, entrepriseId } = req.query;
    let mail = null;
    if (entrepriseId) {
      const e = db.data.entreprises.find((x) => x.id === entrepriseId);
      if (!e || !estVisiblePar(e, req.utilisateur)) return res.status(404).json({ error: "Fiche introuvable." });
      mail = (e.emails || []).find((x) => x.id === mailId);
    } else {
      const m = nonRattaches().find((x) => x.id === mailId);
      if (m && peutGererNonRattache(m, req.utilisateur)) mail = m;
    }
    if (!mail) return res.status(404).json({ error: "Mail introuvable." });
    const piece = (mail.imagesRecues || []).find((p) => p.id === req.params.pieceId);
    if (!piece) return res.status(404).json({ error: "Image introuvable." });
    const chemin = cheminImageRecue(piece.id);
    if (!chemin) return res.status(404).json({ error: "Image introuvable sur le serveur." });
    res.setHeader("Content-Type", piece.type || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.send(fs.readFileSync(chemin));
  });

  // Relie un mail « à rattacher » à une fiche : il rejoint le fil de la
  // fiche et l'adresse de l'expéditeur est ajoutée à ses contacts (les
  // prochains mails de cette personne y arriveront directement).
  app.post("/api/boite-mail/a-rattacher/:id/rattacher", exigerAuth, async (req, res) => {
    const i = nonRattaches().findIndex((x) => x.id === req.params.id);
    if (i === -1) return res.status(404).json({ error: "Mail introuvable." });
    if (!peutGererNonRattache(nonRattaches()[i], req.utilisateur)) return res.status(403).json({ error: "Réservé aux administrateurs." });
    const e = db.data.entreprises.find((x) => x.id === req.body.entrepriseId);
    if (!e) return res.status(404).json({ error: "Fiche introuvable." });
    // Jamais un mail d'un espace rattaché à une fiche d'un autre espace
    // (sinon un mail OETH se retrouverait dans le fil « Boîte mail » d'une
    // fiche CEE, ou l'inverse).
    if (espaceDe(e) !== espaceDuMailNonRattache(nonRattaches()[i])) {
      return res.status(400).json({ error: "Ce mail appartient à un autre espace que cette fiche." });
    }
    const [m] = nonRattaches().splice(i, 1);
    e.emails = e.emails || [];
    e.emails.unshift({ ...m, lu: true });
    e.emails.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    e.contact = e.contact || {};
    ajouterEmailFiche(e.contact, m.de, `Ajoutée en rattachant un mail reçu (${req.utilisateur.prenom || req.utilisateur.email})`);
    await db.write();
    res.json({ ok: true, entrepriseId: e.id, entrepriseNom: e.nom });
  });

  // Supprime un mail « à rattacher » (publicité, spam, mail hors sujet).
  app.delete("/api/boite-mail/a-rattacher/:id", exigerAuth, async (req, res) => {
    const i = nonRattaches().findIndex((x) => x.id === req.params.id);
    if (i === -1) return res.json({ ok: true });
    if (!peutGererNonRattache(nonRattaches()[i], req.utilisateur)) return res.status(403).json({ error: "Réservé aux administrateurs." });
    nonRattaches().splice(i, 1);
    await db.write();
    res.json({ ok: true });
  });
}
