// « Mon compte » : chaque utilisateur (agent, superviseur, administrateur)
// modifie lui-même son nom, son adresse e-mail de connexion et son mot de
// passe — en cliquant sur son nom en haut du CRM (voir MonCompte.jsx).
// Sécurité : si le compte a déjà un mot de passe, il est demandé pour
// changer l'e-mail ou le mot de passe (une session laissée ouverte ne suffit
// pas à prendre le contrôle du compte).
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import db from "./db.js";
import { definirMotDePasse, trouverUtilisateurParEmail } from "./auth.js";

const EMAIL_VALIDE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function verifierActuel(utilisateur, motDePasse) {
  if (!utilisateur.motDePasseHash) return true; // compte sans mot de passe (lien magique)
  return bcrypt.compare(String(motDePasse || ""), utilisateur.motDePasseHash);
}

export function enregistrerRoutesMonCompte(app, { exigerAuth }) {
  app.get("/api/moi/compte", exigerAuth, (req, res) => {
    const u = req.utilisateur;
    res.json({
      email: u.email,
      prenom: u.prenom || "",
      nom: u.nom || "",
      role: u.role,
      aMotDePasse: Boolean(u.motDePasseHash),
      signaturePersonnelle: u.signaturePersonnelle || null,
      telephonePersonnel: u.telephonePersonnel || null,
    });
  });

  app.post("/api/moi/profil", exigerAuth, async (req, res) => {
    const u = req.utilisateur;
    const prenom = String(req.body.prenom ?? u.prenom ?? "").trim().slice(0, 60);
    const nom = String(req.body.nom ?? u.nom ?? "").trim().slice(0, 60);
    if (!prenom) return res.status(400).json({ error: "Le prénom est obligatoire." });
    u.prenom = prenom;
    u.nom = nom;
    await db.write();
    res.json({ ok: true, prenom, nom });
  });

  app.post("/api/moi/email", exigerAuth, async (req, res) => {
    const u = req.utilisateur;
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!EMAIL_VALIDE.test(email) || email.length > 200) return res.status(400).json({ error: "Adresse e-mail invalide." });
    if (email === u.email) return res.json({ ok: true, email });
    const existant = trouverUtilisateurParEmail(email);
    if (existant && existant.id !== u.id) return res.status(409).json({ error: "Cette adresse est déjà utilisée par un autre compte." });
    if (!(await verifierActuel(u, req.body.motDePasse))) return res.status(403).json({ error: "Mot de passe actuel incorrect." });
    const ancien = u.email;
    u.email = email;
    await db.write();
    console.log(`[compte] ${ancien} → ${email} (changé par l'utilisateur).`);
    res.json({ ok: true, email });
  });

  // Ligne personnelle (nom/fonction) ajoutée sous la signature officielle du
  // pôle, qui ne change pas (voir construireSignature, mailSignature.js) —
  // une fois enregistrée, elle reste figée telle quelle (ne suit plus
  // automatiquement un changement ultérieur de prénom/nom) jusqu'à ce que
  // l'agent revienne lui-même la modifier. Texte vide = retour au nom de
  // profil affiché par défaut (voir signaturePersonnelle: null côté GET).
  // `telephone` : numéro personnel propre à cet agent, qui remplace alors le
  // numéro générique du pôle dans ses propres mails (voir construireSignature) —
  // chacun le règle pour lui-même, jamais un défaut commun à tous les agents.
  app.post("/api/moi/signature", exigerAuth, async (req, res) => {
    const u = req.utilisateur;
    const texte = String(req.body.texte || "").trim().slice(0, 300);
    const telephone = String(req.body.telephone || "").trim().slice(0, 40);
    u.signaturePersonnelle = texte || null;
    u.telephonePersonnel = telephone || null;
    await db.write();
    res.json({ ok: true, signaturePersonnelle: u.signaturePersonnelle, telephonePersonnel: u.telephonePersonnel });
  });

  // Modèles de mail personnels : un texte (objet + corps) que l'agent
  // réutilise pour plusieurs prospects différents, à l'inverse d'un brouillon
  // (lié à une seule fiche, voir entreprise.brouillons). Propre à chaque
  // compte — jamais partagé entre agents, contrairement aux "Modèles de
  // mails" du menu du haut (gabarits communs gérés par l'administrateur).
  app.get("/api/moi/modeles", exigerAuth, (req, res) => {
    res.json(req.utilisateur.modeles || []);
  });

  app.post("/api/moi/modeles", exigerAuth, async (req, res) => {
    const u = req.utilisateur;
    const nom = String(req.body.nom || "").trim().slice(0, 80);
    const objet = String(req.body.objet || "").trim();
    const corps = String(req.body.corps || "").trim();
    if (!nom) return res.status(400).json({ error: "Donnez un nom à ce modèle." });
    if (!objet && !corps) return res.status(400).json({ error: "Le modèle est vide." });
    u.modeles = Array.isArray(u.modeles) ? u.modeles : [];
    const modele = { id: nanoid(), nom, objet, corps, date: new Date().toISOString() };
    u.modeles.unshift(modele);
    await db.write();
    res.status(201).json(modele);
  });

  app.delete("/api/moi/modeles/:id", exigerAuth, async (req, res) => {
    const u = req.utilisateur;
    u.modeles = (u.modeles || []).filter((m) => m.id !== req.params.id);
    await db.write();
    res.json({ ok: true });
  });

  app.post("/api/moi/mot-de-passe", exigerAuth, async (req, res) => {
    const u = req.utilisateur;
    const nouveau = String(req.body.nouveau || "");
    if (!(await verifierActuel(u, req.body.actuel))) return res.status(403).json({ error: "Mot de passe actuel incorrect." });
    if (!nouveau) return res.status(400).json({ error: "Saisissez le nouveau mot de passe." });
    try {
      await definirMotDePasse(u.id, nouveau);
      res.json({ ok: true });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
}
