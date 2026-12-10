// Images intégrées (captures d'écran collées, logos…) dans un mail REÇU par
// la Boîte mail du CRM. mailparser (voir mail.js) les sort dans
// `parsed.attachments`, référencées depuis le HTML par un `cid:` — sans les
// enregistrer nous-mêmes, elles sont perdues dès la relève : le `cid:` ne
// pointe vers rien dans un navigateur, et le texte brut généré par le client
// de l'expéditeur (Gmail notamment) ne garde qu'un repère "[image: nom.png]"
// à la place, sans les données. Stockées sur le disque persistant (même
// disque que la base, voir DOSSIER_DONNEES dans db.js), jamais en base64
// dans db.json qui est réécrit en entier à chaque sauvegarde — même principe
// que academtradeDocuments.js pour les pièces d'identité AcademTrade.
//
// Le fichier est nommé par son seul id (nanoid), sans extension : le type
// MIME d'origine est gardé à part (voir `type` ci-dessous) et resservi tel
// quel. Rien d'autre que cet id, ce nom, cette taille et ce type n'est jamais
// stocké sur l'objet mail en base — en particulier jamais le chemin disque
// réel, qui pourrait sinon fuiter vers le client via un des nombreux endroits
// où un mail est renvoyé tel quel (ex. enrichir(), index.js).
import fs from "fs";
import path from "path";
import { nanoid } from "nanoid";
import { DOSSIER_DONNEES } from "./db.js";

const DOSSIER_PIECES_JOINTES = path.join(DOSSIER_DONNEES, "mail-pieces-jointes");
fs.mkdirSync(DOSSIER_PIECES_JOINTES, { recursive: true });

const TAILLE_MAX_OCTETS = 8 * 1024 * 1024; // 8 Mo par image
const MAX_PAR_MAIL = 6;
const ID_VALIDE = /^[A-Za-z0-9_-]+$/;

// `attachments` : tel que retourné par mailparser (simpleParser().attachments)
// — ne garde que les images (une capture d'écran, un logo…) : les autres
// pièces jointes (PDF, Word…) ne s'affichent pas inline dans un mail et
// restent hors scope ici.
export function enregistrerImagesRecues(attachments) {
  const images = (attachments || []).filter(
    (a) => a.contentType?.startsWith("image/") && a.content?.length > 0 && a.content.length <= TAILLE_MAX_OCTETS
  );
  return images.slice(0, MAX_PAR_MAIL).map((a) => {
    const id = nanoid();
    fs.writeFileSync(path.join(DOSSIER_PIECES_JOINTES, id), a.content);
    return { id, nomOriginal: a.filename || "image", taille: a.content.length, type: a.contentType };
  });
}

// `id` vient toujours d'un paramètre de route (entrée utilisateur) : jamais
// de chemin construit sans valider d'abord ce format (nanoid, sans "/" ni
// "..") pour écarter toute remontée de chemin.
export function cheminImageRecue(id) {
  if (!ID_VALIDE.test(String(id || ""))) return null;
  const chemin = path.join(DOSSIER_PIECES_JOINTES, id);
  return fs.existsSync(chemin) ? chemin : null;
}
