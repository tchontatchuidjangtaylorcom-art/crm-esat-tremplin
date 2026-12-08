// Équipes (bureaux) : sous-découpage À L'INTÉRIEUR d'un espace (voir
// espaces.js), orthogonal à la ligne d'activité OETH/CEE — un bureau
// physique (Cameroun, Paris...) avec son propre manager, ses propres
// agents, et son propre stock de fiches, sans jamais voir celui d'un autre
// bureau. Demande du fondateur (2026-11-07) : plusieurs bureaux, chacun
// avec un manager qui ne voit que les clients de sa propre équipe.
//
// Chaque fiche porte un `equipeId` (comme elle porte déjà un `espace`),
// posé à la création (voir creerLeadDepuisSiren dans index.js). Chaque
// compte porte un `equipeId` optionnel : l'équipe à laquelle il appartient.
// Un compte de rôle "manager" voit alors TOUTES les fiches de sa propre
// équipe (pas seulement celles qui lui sont assignées), comme un
// administrateur mais limité à son équipe — voir estVisibleParEquipe,
// branché dans estVisiblePar (index.js).
//
// Boîte mail par équipe : `mail` reste `null` tant que l'équipe n'a pas sa
// propre boîte — elle utilise alors la boîte partagée par défaut (variables
// d'environnement, voir mail.js), exactement le comportement d'aujourd'hui.
// Une fois renseigné, `mail` contient les identifiants de LA boîte réelle de
// ce bureau (ex: Paris), jamais exposés en clair après enregistrement (voir
// sansMotDePasseMail ci-dessous) — à saisir depuis l'écran d'administration
// du CRM, jamais dans un message ou un chat (voir mail.js pour le détail des
// champs attendus : smtpHost/smtpPort, imapHost/imapPort, user, password,
// from, replyTo).
import { nanoid } from "nanoid";
import db from "./db.js";
import { estAdmin, creerUtilisateurParAdmin } from "./auth.js";
import { espaceDe, mailDeEspace } from "./espaces.js";

// URL publique du CRM (même repli que APP_URL dans index.js) : nécessaire ici
// pour que la création de membre ci-dessous (POST /api/mon-equipe/membres)
// puisse envoyer le mail d'invitation via creerUtilisateurParAdmin, sans
// dépendre d'index.js (éviterait un import circulaire).
const APP_URL = process.env.APP_URL || "http://localhost:5173";

export function listeEquipes() {
  if (!Array.isArray(db.data.equipes)) db.data.equipes = [];
  return db.data.equipes;
}

export function equipeParId(id) {
  if (!id) return null;
  return listeEquipes().find((e) => e.id === id) || null;
}

// Config mail propre d'une équipe (ou undefined si elle n'en a pas / id
// inconnu) — à passer directement en `mailEquipe` aux fonctions de mail.js
// (envoyerMail, relaverBoiteMail...), qui restent indépendantes du concept
// d'équipe pour éviter un import circulaire (auth.js importe déjà mail.js).
export function mailDeEquipe(equipeId) {
  return equipeParId(equipeId)?.mail || undefined;
}

// Boîte à utiliser pour l'envoi/la réception des mails d'une fiche donnée :
// celle de son équipe si elle en a une propre, sinon celle de son espace
// (OETH/CEE — domaine dédié, voir espaces.js, mailDeEspace), sinon undefined
// (boîte partagée par défaut, variables d'environnement — voir mail.js).
export function mailDeFiche(entreprise) {
  return mailDeEquipe(entreprise.equipeId) || mailDeEspace(espaceDe(entreprise));
}

// Vrai seulement si l'équipe a sa PROPRE boîte IMAP distincte (hôte ou
// identifiant renseigné) — pas juste une adresse d'expédition personnalisée
// (`from`/`replyTo` seuls, façon alias OVH) sur la boîte partagée : sinon la
// relève automatique (index.js) relèverait deux fois la même boîte.
export function equipeABoitePropre(equipe) {
  return Boolean(equipe?.mail?.imapHost || equipe?.mail?.user);
}

export function estManager(utilisateur) {
  return utilisateur?.role === "manager";
}

// Jamais le MOT DE PASSE de la boîte mail dans une réponse API — le reste
// (hôtes, ports, identifiant, adresses) n'est pas un secret et doit rester
// visible pour que l'écran d'administration puisse préremplir le formulaire
// sans l'écraser à chaque enregistrement (voir la fusion dans la route PUT
// .../mail ci-dessous : un champ non renvoyé garde sa valeur précédente).
export function equipeSansSecrets(equipe) {
  return {
    ...equipe,
    mail: equipe.mail
      ? {
          configuree: true,
          user: equipe.mail.user || null,
          from: equipe.mail.from || null,
          replyTo: equipe.mail.replyTo || null,
          smtpHost: equipe.mail.smtpHost || null,
          smtpPort: equipe.mail.smtpPort || null,
          imapHost: equipe.mail.imapHost || null,
          imapPort: equipe.mail.imapPort || null,
        }
      : null,
  };
}

// Une fiche appartenant à l'équipe du manager connecté, OU à l'une des
// équipes qu'il supervise en plus de la sienne (`equipesSupervisees` —
// demande du fondateur 2026-11-10 : un "manager principal" rattaché à une
// équipe précise, à qui on ajoute à la main la visibilité d'autres équipes,
// sans tout mélanger : chaque fiche garde son propre equipeId, donc son
// équipe d'origine reste toujours identifiable). Visible en plus de ce que
// l'agent voit déjà (ses propres fiches assignées, etc. — voir estVisiblePar
// dans index.js, qui appelle cette fonction en plus de ses propres règles).
//
// `entreprise.equipeId` est posé une fois à la création (equipeDeCreation)
// et resynchronisé à chaque réassignation (voir /api/entreprises/:id/assigner)
// — mais une fiche créée avant l'existence des équipes, ou jamais
// réassignée depuis, peut rester avec equipeId absent alors que l'agent
// actuellement assigné (assigneA) est bien dans l'équipe du manager. Sans ce
// repli, son manager ne voyait pas ses fiches (ex. ses mails reçus) alors
// qu'un agent voit toujours les siennes (assigneA, indépendamment de
// equipeId). Repli UNIQUEMENT sur l'équipe actuelle de l'agent assigné —
// jamais plus large : un manager ne voit toujours que sa propre équipe (et
// celles qu'il supervise explicitement), jamais celle d'un autre.
export function estVisibleParEquipe(entreprise, utilisateur) {
  if (!estManager(utilisateur)) return false;
  const agentAssigne = entreprise.assigneA ? db.data.utilisateurs.find((u) => u.id === entreprise.assigneA) : null;
  const equipeFiche = entreprise.equipeId || agentAssigne?.equipeId || null;
  if (!equipeFiche) return false;
  if (equipeFiche === utilisateur.equipeId) return true;
  return Boolean(utilisateur.equipesSupervisees?.includes(equipeFiche));
}

// Classe, pour le diagnostic « mails reçus manquants » d'un manager (voir
// POST /api/equipes/:id/diagnostiquer-mails, index.js), ce qu'un mail REÇU
// sur la boîte propre d'une équipe devient une fois son expéditeur rattaché
// à une fiche (même logique d'équipe que estVisibleParEquipe ci-dessus) :
//  - "visible"      : déjà vu par ce manager (fiche de sa propre équipe, ou
//                      de l'une de celles qu'il supervise en plus).
//  - "orpheline"     : fiche sans équipe ET sans agent assigné (jamais
//                      rattachée à personne) — seul cas réparé automatiquement
//                      par ce diagnostic, qui lui attribue alors cette
//                      équipe (equipeId), puisqu'aucune autre équipe ne peut
//                      en être privée.
//  - "autre_equipe"  : fiche qui appartient légitimement à une autre équipe
//                      ou à un agent d'une autre équipe — JAMAIS touchée,
//                      jamais montrée à ce manager (la règle du fondateur :
//                      un manager ne voit que sa propre équipe).
//  - "archivee"      : fiche trouvée seulement dans les archives — la Boîte
//                      mail ne liste les mails d'aucune fiche archivée, pour
//                      personne (manager ou admin) ; signalé à part, non
//                      réparé ici (changement plus large, hors de ce
//                      diagnostic).
export function classerFicheMailEquipe(fiche, enArchive, equipe) {
  if (enArchive) return "archivee";
  const agentAssigne = fiche.assigneA ? db.data.utilisateurs.find((u) => u.id === fiche.assigneA) : null;
  const equipeFiche = fiche.equipeId || agentAssigne?.equipeId || null;
  if (equipeFiche === equipe.id) return "visible";
  if (!equipeFiche) return "orpheline";
  return "autre_equipe";
}

// Équipe à poser sur une fiche à sa création : celle de l'agent auquel elle
// est assignée d'emblée, sinon celle du compte qui la crée (import, recherche
// ponctuelle). Une ré-attribution ultérieure à un agent d'une autre équipe
// (voir /api/entreprises/:id/assigner) met à jour l'équipe de la fiche pour
// suivre son nouvel agent ; seul l'espace d'origine, lui, ne change jamais.
export function equipeDeCreation({ assigneA, utilisateur } = {}) {
  const agent =
    (assigneA && db.data.utilisateurs.find((u) => u.id === assigneA)) || utilisateur || null;
  return agent?.equipeId || null;
}

// Même logique de rédaction que sansMotDePasse dans index.js (le hash du mot
// de passe n'est jamais renvoyé par l'API) — dupliquée ici en local plutôt
// qu'importée depuis index.js pour éviter un import circulaire (index.js
// importe déjà equipes.js).
function membreSansMotDePasse(utilisateur) {
  const { motDePasseHash, ...reste } = utilisateur;
  return { ...reste, aUnMotDePasse: Boolean(motDePasseHash) };
}

export function installerEquipes(app, { exigerAdmin, exigerAuth }) {
  // "Mon équipe" : version restreinte, pour un manager, de l'écran "Gestion
  // des accès" — seulement les membres de SA PROPRE équipe (equipeId tiré de
  // req.utilisateur, jamais d'un paramètre client), lecture + ajout d'agent.
  // Jamais les autres équipes, jamais la promotion/suppression de comptes
  // (demande du fondateur 2026-11-10 — voir aussi KPIs équipe et Campagnes,
  // mêmes principes, index.js et campagnes.js).
  app.get("/api/mon-equipe", exigerAuth, (req, res) => {
    if (!estManager(req.utilisateur) || !req.utilisateur.equipeId) {
      return res.status(403).json({ error: "Réservé aux managers d'équipe." });
    }
    const equipe = equipeParId(req.utilisateur.equipeId);
    res.json({
      equipe: equipe ? equipeSansSecrets(equipe) : null,
      membres: db.data.utilisateurs
        .filter((u) => u.equipeId === req.utilisateur.equipeId)
        .map(membreSansMotDePasse),
    });
  });

  app.post("/api/mon-equipe/membres", exigerAuth, async (req, res) => {
    if (!estManager(req.utilisateur) || !req.utilisateur.equipeId) {
      return res.status(403).json({ error: "Réservé aux managers d'équipe." });
    }
    try {
      // Seuls ces 4 champs sont pris en compte : rôle et équipe sont toujours
      // ceux du manager connecté, jamais une valeur envoyée par le client
      // (tout autre champ du corps de la requête — role, equipeId, siret… —
      // est simplement ignoré).
      const { utilisateur, mailEnvoye, motDePasseProvisoire } = await creerUtilisateurParAdmin(req.body.email, {
        prenom: String(req.body.prenom || "").trim(),
        nom: String(req.body.nom || "").trim(),
        telephone: String(req.body.telephone || "").trim(),
        role: "agent",
        equipeId: req.utilisateur.equipeId,
        appUrl: APP_URL,
      });
      // Le nouvel agent hérite de l'espace (OETH/CEE) de l'équipe de son
      // manager, s'il en a un — sinon il reste sans espace, comme un compte
      // créé sans équipe depuis l'admin.
      const equipe = equipeParId(req.utilisateur.equipeId);
      if (equipe?.espace) {
        utilisateur.espaces = [equipe.espace];
        await db.write();
      }
      res.status(201).json({
        utilisateur: membreSansMotDePasse(utilisateur),
        mailEnvoye,
        motDePasseProvisoire,
      });
    } catch (e) {
      const statutHttp =
        e.code === "EMAIL_INVALIDE" || e.code === "NOM_REQUIS" || e.code === "MOT_DE_PASSE_TROP_COURT"
          ? 400
          : e.code === "COMPTE_EXISTANT"
          ? 409
          : 500;
      res.status(statutHttp).json({ error: e.message });
    }
  });

  app.get("/api/equipes", exigerAdmin, (req, res) => {
    res.json(listeEquipes().map(equipeSansSecrets));
  });

  app.post("/api/equipes", exigerAdmin, async (req, res) => {
    const nom = String(req.body.nom || "").trim();
    if (!nom) return res.status(400).json({ error: "Le nom de l'équipe est obligatoire." });
    const espace = String(req.body.espace || "").trim() || "oeth";
    const equipe = {
      id: nanoid(),
      nom,
      espace,
      managerId: req.body.managerId || null,
      actif: true,
      mail: null,
      dateCreation: new Date().toISOString(),
    };
    listeEquipes().push(equipe);
    await db.write();
    res.status(201).json(equipeSansSecrets(equipe));
  });

  app.put("/api/equipes/:id", exigerAdmin, async (req, res) => {
    const equipe = equipeParId(req.params.id);
    if (!equipe) return res.status(404).json({ error: "Équipe introuvable." });
    if (req.body.nom !== undefined) equipe.nom = String(req.body.nom || "").trim() || equipe.nom;
    if (req.body.espace !== undefined) equipe.espace = String(req.body.espace || "").trim() || equipe.espace;
    if (req.body.managerId !== undefined) equipe.managerId = req.body.managerId || null;
    if (req.body.actif !== undefined) equipe.actif = Boolean(req.body.actif);
    await db.write();
    res.json(equipeSansSecrets(equipe));
  });

  // Boîte mail propre à l'équipe — route séparée (champs sensibles),
  // appelée depuis l'écran d'administration uniquement. `mail: null` dans le
  // corps retire ENTIÈREMENT la boîte propre (l'équipe retombe sur la boîte
  // partagée) — pour le reste, un champ non renvoyé (ou vide) GARDE sa
  // valeur précédente plutôt que d'être effacé : le mot de passe n'étant
  // jamais renvoyé par l'API (voir equipeSansSecrets), le formulaire
  // d'administration ne peut de toute façon pas le réafficher pour le
  // renvoyer tel quel à chaque enregistrement.
  app.put("/api/equipes/:id/mail", exigerAdmin, async (req, res) => {
    const equipe = equipeParId(req.params.id);
    if (!equipe) return res.status(404).json({ error: "Équipe introuvable." });
    const m = req.body.mail;
    if (!m) {
      equipe.mail = null;
    } else {
      const avant = equipe.mail || {};
      equipe.mail = {
        smtpHost: String(m.smtpHost || "").trim() || avant.smtpHost || null,
        smtpPort: Number(m.smtpPort) || avant.smtpPort || null,
        imapHost: String(m.imapHost || "").trim() || avant.imapHost || null,
        imapPort: Number(m.imapPort) || avant.imapPort || null,
        user: String(m.user || "").trim() || avant.user || null,
        password: String(m.password || "").trim() || avant.password || null,
        from: String(m.from || "").trim() || avant.from || null,
        replyTo: String(m.replyTo || "").trim() || avant.replyTo || null,
      };
    }
    await db.write();
    res.json(equipeSansSecrets(equipe));
  });

  // Équipe d'un compte (écran "Gestion des accès"), même esprit que
  // PUT /api/utilisateurs/:id/espaces dans espaces.js.
  app.put("/api/utilisateurs/:id/equipe", exigerAdmin, async (req, res) => {
    const utilisateur = db.data.utilisateurs.find((u) => u.id === req.params.id);
    if (!utilisateur) return res.status(404).json({ error: "Compte introuvable." });
    const equipeId = req.body.equipeId || null;
    if (equipeId && !equipeParId(equipeId)) return res.status(400).json({ error: "Équipe inconnue." });
    utilisateur.equipeId = equipeId;
    await db.write();
    res.json({ id: utilisateur.id, equipeId });
  });

  // Équipes supplémentaires supervisées par un manager ("manager principal"),
  // en plus de sa propre équipe (equipeId) — voir estVisibleParEquipe
  // ci-dessus. Remplace entièrement la liste à chaque appel (plus simple
  // qu'une fusion ici : pas de secret à préserver, contrairement à la boîte
  // mail).
  app.put("/api/utilisateurs/:id/equipes-supervisees", exigerAdmin, async (req, res) => {
    const utilisateur = db.data.utilisateurs.find((u) => u.id === req.params.id);
    if (!utilisateur) return res.status(404).json({ error: "Compte introuvable." });
    const equipeIds = Array.isArray(req.body.equipeIds) ? [...new Set(req.body.equipeIds)] : [];
    const inconnue = equipeIds.find((id) => !equipeParId(id));
    if (inconnue) return res.status(400).json({ error: "Équipe inconnue." });
    utilisateur.equipesSupervisees = equipeIds;
    await db.write();
    res.json({ id: utilisateur.id, equipesSupervisees: equipeIds });
  });
}
