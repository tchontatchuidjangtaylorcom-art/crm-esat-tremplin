// Signature électronique interne des contrats (ex. convention
// d'accompagnement) — portage du système "maison" de SOS Company (voir
// _kit_signature_electronique_PORTAGE.md, dépôt sos-super-app), réimplémenté
// nativement dans le socle de CE CRM plutôt que sur Supabase : ce CRM n'a
// aucune trace de Supabase, ses rôles Express (exigerSuperAdmin) jouent déjà
// le rôle des policies RLS, envoyerMail()/Resend remplace l'appel à une Edge
// Function dédiée, et pdfkit (déjà une dépendance, voir pdfRapport.js)
// remplace pdf-lib. Validé avec Capi avant le codage (architecture +
// périmètre : contrats seulement, pas de devis/facture pour ce CRM).
//
// Le PDF signé n'est JAMAIS stocké : comme enrichir() ailleurs dans ce CRM,
// il est recalculé à la demande à partir du texte figé, de son empreinte
// SHA-256, des images de signature (PNG en base64, petites) et du journal —
// tous conservés dans db.json. Ça évite d'avoir besoin d'un stockage de
// fichiers binaires dédié (l'équivalent du bucket Supabase "contrats").
//
// Identité légale de l'émetteur : voir contratsIdentite.js, volontairement
// vide tant qu'elle n'a pas été transmise par le fondateur — tant qu'elle
// est absente, la création et la signature de contrats sont bloquées
// (IDENTITE_NON_CONFIGUREE). Pareil pour les modèles : contratsModeles est
// vide par défaut, rien ne peut être envoyé tant qu'aucun modèle n'a été
// créé par un Super Admin depuis l'onglet Contrats.
import { createHash, randomBytes, randomInt } from "crypto";
import { nanoid } from "nanoid";
import PDFDocument from "pdfkit";
import db from "./db.js";
import { envoyerMail } from "./mail.js";
import { IDENTITE_CONTRAT } from "./contratsIdentite.js";

// Même repli que APP_URL dans index.js/equipes.js — utilisé ici pour
// construire le lien de signature envoyé par e-mail.
const APP_URL = process.env.APP_URL || "http://localhost:5173";

const VALIDITE_LIEN_JOURS = 30;
const VALIDITE_LIEN_MS = VALIDITE_LIEN_JOURS * 86400000;
const VALIDITE_CODE_MS = 15 * 60000;
const DELAI_MIN_RENVOI_CODE_MS = 60000;
const MAX_ENVOIS_CODE = 10;
const MAX_TENTATIVES_CODE = 5;

function etat() {
  db.data.contratsModeles = db.data.contratsModeles || [];
  db.data.contrats = db.data.contrats || [];
  db.data.contratsCompteurs = db.data.contratsCompteurs || {};
  return db.data;
}

function sha256(texte) {
  return createHash("sha256").update(String(texte), "utf8").digest("hex");
}
function jetonAleatoire() {
  return randomBytes(32).toString("base64url");
}
function codeSixChiffres() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}
function masquerEmail(e) {
  const [u, d] = String(e).split("@");
  return d ? `${u.slice(0, 2)}${"•".repeat(Math.max(1, u.length - 2))}@${d}` : e;
}
function pngDepuisDataUrl(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m || m[1].length > 600000) return null;
  return Buffer.from(m[1], "base64");
}

// Remplace les {{variables}} ; renvoie aussi la liste de celles restées vides.
function remplirModele(corps, variables, valeurParDefaut) {
  const manquantes = new Set();
  const texte = String(corps).replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, cle) => {
    const v = String(variables[cle] ?? "").trim();
    if (v) return v;
    manquantes.add(cle);
    return valeurParDefaut ?? `{{${cle}}}`;
  });
  return { texte, manquantes: [...manquantes] };
}

async function attribuerNumeroContrat(annee) {
  const d = etat();
  d.contratsCompteurs[annee] = (d.contratsCompteurs[annee] || 0) + 1;
  await db.write();
  return d.contratsCompteurs[annee];
}

// Identité légale affichée (e-mail, PDF, certificat) — voir contratsIdentite.js.
function identiteContrat() {
  if (!IDENTITE_CONTRAT) {
    const erreur = new Error(
      "Identité légale de l'émetteur non configurée (voir server/src/contratsIdentite.js) — aucun contrat ne peut être créé ni signé tant qu'elle n'est pas renseignée."
    );
    erreur.code = "IDENTITE_NON_CONFIGUREE";
    throw erreur;
  }
  return IDENTITE_CONTRAT;
}

function journal(contrat, type, extra = {}) {
  contrat.journal = contrat.journal || [];
  contrat.journal.push({ type, date: new Date().toISOString(), ...extra });
}

const LIBELLE_EVENEMENT = {
  cree: "Contrat créé dans le CRM",
  envoye: "Lien de signature envoyé par e-mail",
  renvoye: "Nouveau lien envoyé",
  consulte: "Contrat ouvert par le signataire",
  code_envoye: "Code de confirmation envoyé par e-mail",
  code_incorrect: "Code de confirmation incorrect",
  signe: "Signé par le signataire",
  contresigne: "Contresigné",
  annule: "Contrat annulé",
};

// Ne renvoie jamais le `secret` (hash du jeton, hash/état du code) au
// personnel — même logique que enrichir()/enrichirPourListe() ailleurs dans
// ce CRM : certains champs existent en base mais ne sortent jamais tels quels.
function pourStaff(c) {
  const { secret, ...reste } = c;
  return reste;
}

// ------------------------------------------------------------------ PDF
const BLEU = "#1e3a8a";
const GRIS_TEXTE = "#334155";
const GRIS_CLAIR = "#64748b";
const FILET = "#cbd5e1";

function formatDateHeureFr(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(",", " à");
}

const ESTTITRE = (l) => /^(ARTICLE\s|ENTRE LES SOUSSIGNÉS|IL A ÉTÉ CONVENU|ET)$/i.test(l.trim()) || /^ARTICLE\s/i.test(l.trim());

// `c` : enregistrement contrat complet (y compris secret, ignoré ici).
// Génère le PDF final (contrat + 2 signatures + certificat de preuve si
// contresigné) à la demande — jamais stocké, voir l'en-tête du fichier.
export function genererPdfContrat(c) {
  const identite = identiteContrat();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 56, bufferPages: true });
    const chunks = [];
    doc.on("data", (d) => chunks.push(d));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const largeur = doc.page.width - 112;

    doc.fillColor(BLEU).font("Helvetica-Bold").fontSize(16).text(identite.raisonSociale, 56, 50);
    doc.fillColor(GRIS_CLAIR).font("Helvetica").fontSize(9).text("Contrat signé électroniquement", 56, 72);
    doc.fillColor(GRIS_TEXTE).font("Helvetica-Bold").fontSize(10).text(c.numero, 56, 72, { width: largeur, align: "right" });
    doc.moveTo(56, 92).lineTo(doc.page.width - 56, 92).strokeColor(FILET).lineWidth(1).stroke();

    doc.moveDown(2);
    doc.fillColor(BLEU).font("Helvetica-Bold").fontSize(13).text(c.titre.toUpperCase(), { width: largeur, align: "center" });
    doc.moveDown(1);

    for (const ligneBrute of String(c.corps).replace(/\r/g, "").split("\n")) {
      const ligne = ligneBrute.trim();
      if (!ligne) {
        doc.moveDown(0.4);
        continue;
      }
      doc
        .fillColor(GRIS_TEXTE)
        .font(ESTTITRE(ligne) ? "Helvetica-Bold" : "Helvetica")
        .fontSize(10)
        .text(ligne, { width: largeur });
      doc.moveDown(0.3);
    }

    // Bloc signatures.
    doc.moveDown(1.5);
    if (doc.y > doc.page.height - 200) doc.addPage();
    const yHaut = doc.y;
    const colLargeur = (largeur - 20) / 2;
    const blocs = [
      { x: 56, entete: `Pour ${identite.raisonSociale}`, nom: c.contresigneNom, img: c.signatureAdmin, le: c.contresigneLe },
      { x: 56 + colLargeur + 20, entete: "Le signataire — lu et approuvé", nom: c.signeNomSaisi || c.signataireNom, img: c.signatureSignataire, le: c.signeLe },
    ];
    for (const b of blocs) {
      doc.fillColor(GRIS_CLAIR).font("Helvetica-Bold").fontSize(9).text(b.entete, b.x, yHaut, { width: colLargeur });
      doc.rect(b.x, yHaut + 14, colLargeur, 78).strokeColor(FILET).lineWidth(1).stroke();
      if (b.img) {
        try {
          doc.image(b.img, b.x + 8, yHaut + 18, { fit: [colLargeur - 16, 70] });
        } catch {
          // image illisible : on laisse le cadre vide plutôt que de bloquer le PDF.
        }
      } else {
        doc.fillColor(GRIS_CLAIR).font("Helvetica").fontSize(9).text("En attente de signature", b.x + 8, yHaut + 46);
      }
      doc.fillColor(GRIS_TEXTE).font("Helvetica-Bold").fontSize(9.5).text(String(b.nom || "").slice(0, 60), b.x, yHaut + 96);
      doc.fillColor(GRIS_CLAIR).font("Helvetica").fontSize(8).text(b.le ? `Signé électroniquement le ${formatDateHeureFr(b.le)}` : "", b.x, yHaut + 110, { width: colLargeur });
    }
    doc.y = yHaut + 130;

    // Certificat de signature (page dédiée), seulement une fois contresigné.
    if (c.statut === "contresigne") {
      doc.addPage();
      doc.fillColor(BLEU).font("Helvetica-Bold").fontSize(13).text("CERTIFICAT DE SIGNATURE ÉLECTRONIQUE");
      doc.fillColor(GRIS_CLAIR).font("Helvetica").fontSize(9).text("Ce certificat fait partie intégrante du contrat. Il récapitule les éléments de preuve conservés.");
      doc.moveDown(1);
      const ligne = (lib, val) => {
        doc.fillColor(GRIS_CLAIR).font("Helvetica-Bold").fontSize(9).text(lib, { continued: false });
        doc.fillColor(GRIS_TEXTE).font("Helvetica").fontSize(9).text(String(val ?? "—"));
        doc.moveDown(0.3);
      };
      ligne("Contrat", `${c.numero} — ${c.titre}`);
      ligne("Empreinte SHA-256 du texte", c.hashCorps);
      doc.moveDown(0.4);
      ligne("Signataire", c.signataireNom);
      ligne("Nom saisi à la signature", c.signeNomSaisi);
      ligne("E-mail vérifié par code", c.signataireEmail);
      ligne("Téléphone", c.signataireTelephone);
      ligne(`Date et heure${identite.ville ? ` (${identite.ville})` : ""}`, formatDateHeureFr(c.signeLe));
      ligne("Adresse IP", c.signeIp);
      ligne("Appareil", String(c.signeUserAgent || "—").slice(0, 220));
      doc.moveDown(0.4);
      ligne("Contresignataire", c.contresigneNom);
      ligne(`Date et heure${identite.ville ? ` (${identite.ville})` : ""}`, formatDateHeureFr(c.contresigneLe));
      doc.moveDown(0.6);
      doc.fillColor(BLEU).font("Helvetica-Bold").fontSize(10).text("JOURNAL");
      doc.moveDown(0.2);
      for (const e of c.journal || []) {
        ligne(formatDateHeureFr(e.date), `${LIBELLE_EVENEMENT[e.type] || e.type}${e.ip ? ` — IP ${e.ip}` : ""}`);
      }
      doc.moveDown(0.6);
      doc
        .fillColor(GRIS_CLAIR)
        .font("Helvetica")
        .fontSize(8.5)
        .text(
          `Méthode : lien de signature personnel envoyé à l'adresse e-mail du signataire, confirmation de l'identité par un code à usage unique envoyé à cette même adresse, consentement exprès (case « J'ai lu et j'accepte »), signature manuscrite tracée à l'écran. ${identite.baseLegale}`
        );
    }

    // Pied de page.
    const plage = doc.bufferedPageRange();
    for (let i = 0; i < plage.count; i++) {
      doc.switchToPage(plage.start + i);
      doc
        .fillColor(GRIS_CLAIR)
        .font("Helvetica")
        .fontSize(8)
        .text(`${identite.piedPdf} — ${c.numero} — page ${i + 1}/${plage.count}`, 56, doc.page.height - 40, { width: largeur });
    }

    doc.end();
  });
}

// ------------------------------------------------------------------ e-mails
function emailLienSignature(nom, titre, lien, message) {
  const identite = identiteContrat();
  const msg = String(message || "").trim();
  return [
    `Bonjour ${nom},`,
    `${identite.raisonSociale} vous invite à lire et signer électroniquement le document suivant : ${titre}.`,
    ...(msg ? [msg] : []),
    `La signature se fait en quelques minutes depuis votre téléphone ou votre ordinateur : vous lisez le contrat, vous recevez un code de confirmation par e-mail, puis vous signez avec le doigt ou la souris.`,
    lien,
    `Ce lien est personnel et valable ${VALIDITE_LIEN_JOURS} jours. Ne le transférez pas.`,
  ].join("\n\n");
}

function emailCode(nom, titre, code) {
  return [
    `Bonjour ${nom},`,
    `Voici votre code pour signer le contrat « ${titre} » : ${code}`,
    `Ce code est valable 15 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
  ].join("\n\n");
}

// ------------------------------------------------------------------ routes
export function enregistrerRoutesContrats(app, { exigerSuperAdmin, trouverUtilisateurParId }) {
  // -------------------- Modèles (Super Admin) --------------------
  app.get("/api/contrats-modeles", exigerSuperAdmin, (req, res) => {
    res.json(etat().contratsModeles);
  });

  app.put("/api/contrats-modeles/:code", exigerSuperAdmin, async (req, res) => {
    const code = String(req.params.code || "").trim();
    if (!/^[a-z0-9_]+$/.test(code)) return res.status(400).json({ error: "Code de modèle invalide (lettres minuscules, chiffres, _ uniquement)." });
    const { titre, description, corps, actif, ordre } = req.body || {};
    if (!titre || !corps) return res.status(400).json({ error: "Titre et corps du modèle obligatoires." });
    const d = etat();
    const existant = d.contratsModeles.find((m) => m.code === code);
    const maintenant = new Date().toISOString();
    if (existant) {
      Object.assign(existant, {
        titre: String(titre),
        description: description ? String(description) : existant.description,
        corps: String(corps),
        actif: actif !== undefined ? Boolean(actif) : existant.actif,
        ordre: ordre !== undefined ? Number(ordre) : existant.ordre,
        updatedAt: maintenant,
        updatedBy: req.utilisateur.id,
      });
    } else {
      d.contratsModeles.push({
        code,
        titre: String(titre),
        description: description ? String(description) : "",
        corps: String(corps),
        actif: actif !== undefined ? Boolean(actif) : true,
        ordre: ordre !== undefined ? Number(ordre) : d.contratsModeles.length,
        updatedAt: maintenant,
        updatedBy: req.utilisateur.id,
      });
    }
    await db.write();
    res.json(etat().contratsModeles);
  });

  // -------------------- Contrats (Super Admin) --------------------
  app.get("/api/contrats", exigerSuperAdmin, (req, res) => {
    const liste = [...etat().contrats].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(liste.map(pourStaff));
  });

  app.post("/api/contrats", exigerSuperAdmin, async (req, res) => {
    let identite;
    try {
      identite = identiteContrat();
    } catch (e) {
      return res.status(503).json({ error: e.message, code: e.code });
    }
    const d = etat();
    const modele = d.contratsModeles.find((m) => m.code === String(req.body?.modeleCode || "") && m.actif);
    if (!modele) return res.status(404).json({ error: "Modèle de contrat introuvable ou inactif." });
    const sig = req.body?.signataire || {};
    const nom = String(sig.nom || "").trim();
    const email = String(sig.email || "").trim().toLowerCase();
    const telephone = String(sig.telephone || "").trim();
    if (!nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Nom et e-mail valides du signataire obligatoires." });
    }
    const variables = {};
    for (const [k, v] of Object.entries(req.body?.variables || {})) variables[k] = String(v ?? "").slice(0, 1000);
    Object.assign(variables, {
      nom_signataire: nom,
      email_signataire: email,
      telephone_signataire: telephone || "—",
      date_contrat: new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
    });
    const { texte, manquantes } = remplirModele(modele.corps, variables);
    if (manquantes.length) return res.status(400).json({ error: `Champs à compléter : ${manquantes.join(", ")}`, manquantes });

    let clientId = null;
    if (req.body?.clientId) {
      const fiche = (db.data.entreprises || []).find((e) => e.id === String(req.body.clientId));
      if (!fiche) return res.status(404).json({ error: "Fiche entreprise introuvable." });
      clientId = fiche.id;
    }

    const annee = new Date().getFullYear();
    const numero = `CTR-${annee}-${String(await attribuerNumeroContrat(annee)).padStart(4, "0")}`;
    const jeton = jetonAleatoire();
    const maintenant = new Date().toISOString();
    const contrat = {
      id: nanoid(),
      numero,
      modeleCode: modele.code,
      titre: modele.titre,
      corps: texte,
      hashCorps: sha256(texte),
      variables,
      signataireNom: nom,
      signataireEmail: email,
      signataireTelephone: telephone || null,
      clientId,
      statut: "envoye",
      jetonExpireLe: new Date(Date.now() + VALIDITE_LIEN_MS).toISOString(),
      creePar: req.utilisateur.id,
      envoyeLe: maintenant,
      createdAt: maintenant,
      updatedAt: maintenant,
      journal: [],
      secret: { jetonHash: sha256(jeton), otpHash: null, otpExpireLe: null, otpTentatives: 0, otpEnvois: 0, otpDernierEnvoi: null },
    };
    journal(contrat, "cree", { par: req.utilisateur.email });
    d.contrats.push(contrat);
    await db.write();

    const lien = `${APP_URL}/signer-contrat?j=${jeton}`;
    let erreurEnvoi = null;
    try {
      await envoyerMail({ to: email, subject: `Contrat à signer — ${modele.titre}`, text: emailLienSignature(nom, modele.titre, lien, req.body?.message) });
      journal(contrat, "envoye");
      await db.write();
    } catch (e) {
      erreurEnvoi = e.message;
    }
    res.json({ ok: true, contrat: pourStaff(contrat), lien, erreurEnvoi });
  });

  app.post("/api/contrats/:id/renvoyer", exigerSuperAdmin, async (req, res) => {
    const c = etat().contrats.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: "Contrat introuvable." });
    if (c.statut !== "envoye") return res.status(400).json({ error: "Seul un contrat en attente peut être renvoyé." });
    const jeton = jetonAleatoire();
    c.secret = { jetonHash: sha256(jeton), otpHash: null, otpExpireLe: null, otpTentatives: 0, otpEnvois: 0, otpDernierEnvoi: null };
    c.jetonExpireLe = new Date(Date.now() + VALIDITE_LIEN_MS).toISOString();
    c.envoyeLe = new Date().toISOString();
    c.updatedAt = c.envoyeLe;
    const lien = `${APP_URL}/signer-contrat?j=${jeton}`;
    let erreurEnvoi = null;
    try {
      await envoyerMail({ to: c.signataireEmail, subject: `Contrat à signer — ${c.titre}`, text: emailLienSignature(c.signataireNom, c.titre, lien) });
    } catch (e) {
      erreurEnvoi = e.message;
    }
    journal(c, "renvoye");
    await db.write();
    res.json({ ok: true, lien, erreurEnvoi });
  });

  app.post("/api/contrats/:id/annuler", exigerSuperAdmin, async (req, res) => {
    const c = etat().contrats.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: "Contrat introuvable." });
    if (!["envoye", "signe"].includes(c.statut)) return res.status(400).json({ error: "Ce contrat ne peut plus être annulé." });
    c.statut = "annule";
    c.annuleLe = new Date().toISOString();
    c.updatedAt = c.annuleLe;
    c.secret = { jetonHash: null, otpHash: null, otpExpireLe: null, otpTentatives: 0, otpEnvois: 0, otpDernierEnvoi: null };
    journal(c, "annule", { par: req.utilisateur.email });
    await db.write();
    res.json({ ok: true });
  });

  app.post("/api/contrats/:id/contresigner", exigerSuperAdmin, async (req, res) => {
    const c = etat().contrats.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: "Contrat introuvable." });
    if (c.statut !== "signe") return res.status(400).json({ error: "Le contrat doit d'abord être signé par le signataire." });
    const png = pngDepuisDataUrl(req.body?.signaturePng);
    if (!png) return res.status(400).json({ error: "Tracez votre signature." });
    try {
      identiteContrat();
    } catch (e) {
      return res.status(503).json({ error: e.message, code: e.code });
    }
    c.statut = "contresigne";
    c.contresignePar = req.utilisateur.id;
    c.contresigneNom = String(req.body?.nom || "").trim() || req.utilisateur.prenom || req.utilisateur.email;
    c.signatureAdmin = String(req.body.signaturePng);
    c.contresigneLe = new Date().toISOString();
    c.updatedAt = c.contresigneLe;
    journal(c, "contresigne", { par: req.utilisateur.email });
    await db.write();

    let erreurEnvoi = null;
    try {
      const pdf = await genererPdfContrat(c);
      await envoyerMail({
        to: c.signataireEmail,
        subject: `Votre contrat signé — ${c.titre}`,
        text: `Bonjour ${c.signataireNom},\n\nLe contrat « ${c.titre} » (${c.numero}) est maintenant signé par les deux parties. Vous trouverez en pièce jointe votre exemplaire en PDF, avec le certificat de signature électronique.`,
        attachments: [{ filename: `${c.numero}.pdf`, content: pdf, contentType: "application/pdf" }],
      });
    } catch (e) {
      erreurEnvoi = e.message;
    }
    res.json({ ok: true, contrat: pourStaff(c), erreurEnvoi });
  });

  app.get("/api/contrats/:id/pdf", exigerSuperAdmin, async (req, res) => {
    const c = etat().contrats.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: "Contrat introuvable." });
    if (c.statut !== "contresigne") return res.status(400).json({ error: "Le PDF final n'est disponible qu'une fois le contrat contresigné." });
    try {
      const pdf = await genererPdfContrat(c);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${c.numero}.pdf"`);
      res.send(pdf);
    } catch (e) {
      res.status(503).json({ error: e.message, code: e.code });
    }
  });

  // -------------------- Actions publiques (jeton, page de signature) --------------------
  function trouverParJeton(jeton) {
    if (!jeton || jeton.length < 30) return null;
    const hash = sha256(jeton);
    return etat().contrats.find((c) => c.secret?.jetonHash === hash) || null;
  }

  app.post("/api/signature-publique/ouvrir", async (req, res) => {
    const c = trouverParJeton(String(req.body?.jeton || ""));
    if (!c) return res.status(404).json({ error: "Ce lien n'est pas valide ou a été remplacé par un lien plus récent." });
    if (c.statut === "annule") return res.status(410).json({ error: "Ce contrat a été annulé." });
    const expire = c.statut === "envoye" && c.jetonExpireLe && new Date(c.jetonExpireLe) < new Date();
    if (expire) return res.status(410).json({ error: "Ce lien a expiré. Demandez un nouveau lien à votre contact." });
    journal(c, "consulte");
    await db.write();
    let piedPage = null;
    try {
      piedPage = identiteContrat().piedPage || identiteContrat().raisonSociale;
    } catch {
      // identité non configurée : la page de signature affichera un pied générique.
    }
    res.json({
      numero: c.numero,
      titre: c.titre,
      corps: c.corps,
      statut: c.statut,
      signataireNom: c.signataireNom,
      emailMasque: masquerEmail(c.signataireEmail),
      signeLe: c.signeLe,
      contresigneLe: c.contresigneLe,
      emetteurPied: piedPage,
    });
  });

  app.post("/api/signature-publique/envoyer-code", async (req, res) => {
    const c = trouverParJeton(String(req.body?.jeton || ""));
    if (!c) return res.status(404).json({ error: "Lien invalide." });
    if (c.statut !== "envoye") return res.status(409).json({ error: "Ce contrat est déjà signé." });
    const s = c.secret;
    if (s.otpDernierEnvoi && Date.now() - new Date(s.otpDernierEnvoi).getTime() < DELAI_MIN_RENVOI_CODE_MS) {
      return res.status(429).json({ error: "Patientez une minute avant de demander un nouveau code." });
    }
    if (s.otpEnvois >= MAX_ENVOIS_CODE) return res.status(429).json({ error: "Trop de codes demandés. Contactez votre interlocuteur pour recevoir un nouveau lien." });
    const code = codeSixChiffres();
    s.otpHash = sha256(`${c.id}:${code}`);
    s.otpExpireLe = new Date(Date.now() + VALIDITE_CODE_MS).toISOString();
    s.otpTentatives = 0;
    s.otpEnvois += 1;
    s.otpDernierEnvoi = new Date().toISOString();
    try {
      await envoyerMail({ to: c.signataireEmail, subject: `Votre code de signature : ${code}`, text: emailCode(c.signataireNom, c.titre, code) });
    } catch (e) {
      return res.status(502).json({ error: e.message });
    }
    journal(c, "code_envoye");
    await db.write();
    res.json({ ok: true, emailMasque: masquerEmail(c.signataireEmail) });
  });

  app.post("/api/signature-publique/signer", async (req, res) => {
    const c = trouverParJeton(String(req.body?.jeton || ""));
    if (!c) return res.status(404).json({ error: "Lien invalide." });
    if (c.statut !== "envoye") return res.status(409).json({ error: "Ce contrat est déjà signé." });
    if (req.body?.accepte !== true) return res.status(400).json({ error: "Cochez la case « J'ai lu et j'accepte »." });
    const nomSaisi = String(req.body?.nomSaisi || "").trim().slice(0, 120);
    if (nomSaisi.length < 3) return res.status(400).json({ error: "Saisissez votre nom complet." });
    const png = pngDepuisDataUrl(req.body?.signaturePng);
    if (!png) return res.status(400).json({ error: "Tracez votre signature dans le cadre." });
    const s = c.secret;
    if (!s.otpHash || !s.otpExpireLe || new Date(s.otpExpireLe) < new Date()) return res.status(400).json({ error: "Code expiré : demandez un nouveau code." });
    if (s.otpTentatives >= MAX_TENTATIVES_CODE) return res.status(429).json({ error: "Trop d'essais : demandez un nouveau code." });
    if (sha256(`${c.id}:${String(req.body?.code || "").trim()}`) !== s.otpHash) {
      s.otpTentatives += 1;
      journal(c, "code_incorrect");
      await db.write();
      return res.status(400).json({ error: `Code incorrect (${MAX_TENTATIVES_CODE - s.otpTentatives} essai(s) restant(s)).` });
    }
    if (sha256(c.corps) !== c.hashCorps) return res.status(500).json({ error: "Intégrité du contrat non vérifiée. Contactez votre interlocuteur." });

    const maintenant = new Date().toISOString();
    c.statut = "signe";
    c.signeNomSaisi = nomSaisi;
    c.signatureSignataire = String(req.body.signaturePng);
    c.signeLe = maintenant;
    c.signeIp = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket?.remoteAddress || "inconnue";
    c.signeUserAgent = String(req.headers["user-agent"] || "").slice(0, 400);
    c.updatedAt = maintenant;
    s.otpHash = null;
    journal(c, "signe", { hashCorps: c.hashCorps, nomSaisi });
    await db.write();

    // Prévenir le créateur + les Super Admins qu'il faut contresigner.
    const destinataires = new Set();
    for (const u of db.data.utilisateurs || []) {
      if (u.role === "super_admin" && u.statut === "valide" && u.email) destinataires.add(u.email);
    }
    if (c.creePar) {
      const createur = trouverUtilisateurParId?.(c.creePar);
      if (createur?.email) destinataires.add(createur.email);
    }
    for (const dest of destinataires) {
      try {
        await envoyerMail({
          to: dest,
          subject: `Contrat signé : ${c.signataireNom} — à contresigner`,
          text: `${c.signataireNom} a signé le contrat « ${c.titre} » (${c.numero}). Il reste à le contresigner dans le CRM (onglet Contrats) : le PDF final sera alors envoyé automatiquement au signataire.`,
        });
      } catch {
        // meilleur effort : une notification manquée ne doit pas faire échouer la signature.
      }
    }
    res.json({ ok: true });
  });
}
