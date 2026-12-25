import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../AuthContext.jsx";
import { estAdmin } from "../roles.js";

function idUnique() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Gestion à chaud de plusieurs adresses e-mail pour une même entreprise —
// même convention que GestionTelephones.jsx (e-mail "principal" + liste
// d'alternatifs promouvables, chacun avec une note libre du type "RH",
// "Secondaire"...). Le choix du destinataire pour un envoi donné se fait
// dans le fil de messagerie (voir MessagerieMail.jsx) ; cette section gère
// la liste elle-même.
//
// Suppression réservée aux administrateurs (restriction d'interface, voir
// la même note dans GestionContacts.jsx) : un agent ajoute/modifie
// librement, seul un admin voit le bouton "×".
export default function GestionEmails({ entreprise, onMaj }) {
  const { utilisateur } = useAuth();
  const estAdminConnecte = estAdmin(utilisateur);
  const [emailPrincipal, setEmailPrincipal] = useState(entreprise.contact?.email || "");
  const [notePrincipale, setNotePrincipale] = useState(entreprise.contact?.emailNote || "");
  // Adresse enregistrée entre-temps (ex. trouvée par Claude en arrière-plan).
  useEffect(() => setEmailPrincipal(entreprise.contact?.email || ""), [entreprise.contact?.email]);
  useEffect(() => setNotePrincipale(entreprise.contact?.emailNote || ""), [entreprise.contact?.emailNote]);
  const [nouvelEmail, setNouvelEmail] = useState("");
  const [nouvelleNote, setNouvelleNote] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(null);

  const contact = entreprise.contact || {};
  const alternatifs = contact.emailsAlternatifs || [];

  async function sauvegarderContact(partiel) {
    setEnCours(true);
    setErreur(null);
    try {
      const updated = await api.patchEntreprise(entreprise.id, { contact: { ...contact, ...partiel } });
      onMaj?.(updated);
      return updated;
    } catch (e) {
      setErreur(e.message);
      return null;
    } finally {
      setEnCours(false);
    }
  }

  async function soumettrePrincipal(ev) {
    ev.preventDefault();
    await sauvegarderContact({ email: emailPrincipal.trim() || null, emailNote: notePrincipale.trim() || null });
  }

  async function ajouter(ev) {
    ev.preventDefault();
    if (!nouvelEmail.trim()) return;
    const nouvelleEntree = {
      id: idUnique(),
      email: nouvelEmail.trim(),
      note: nouvelleNote.trim(),
      dateAjout: new Date().toISOString(),
    };
    const updated = await sauvegarderContact({ emailsAlternatifs: [...alternatifs, nouvelleEntree] });
    if (updated) {
      setNouvelEmail("");
      setNouvelleNote("");
    }
  }

  function definirCommePrincipal(alt) {
    const ancienPrincipal = contact.email;
    const ancienneNote = contact.emailNote;
    const autres = alternatifs.filter((a) => a.id !== alt.id);
    if (ancienPrincipal && ancienPrincipal !== alt.email) {
      autres.push({
        id: idUnique(),
        email: ancienPrincipal,
        note: ancienneNote || "Ancien e-mail principal",
        dateAjout: new Date().toISOString(),
      });
    }
    sauvegarderContact({ email: alt.email, emailNote: alt.note || "", emailsAlternatifs: autres });
    setEmailPrincipal(alt.email);
    setNotePrincipale(alt.note || "");
  }

  function retirer(alt) {
    if (!window.confirm(`Supprimer l'adresse ${alt.email} de la fiche ?`)) return;
    sauvegarderContact({ emailsAlternatifs: alternatifs.filter((a) => a.id !== alt.id) });
  }

  // Adresse principale ajoutée par erreur : la première adresse secondaire
  // (s'il y en a une) devient la principale.
  async function retirerPrincipal() {
    if (!contact.email) return;
    const [suivante, ...autres] = alternatifs;
    if (
      !window.confirm(
        `Supprimer l'adresse principale ${contact.email} ?${suivante ? `\n${suivante.email} deviendra l'adresse principale.` : ""}`
      )
    )
      return;
    const updated = await sauvegarderContact({
      email: suivante?.email || null,
      emailNote: suivante?.note || null,
      emailsAlternatifs: autres,
    });
    if (updated) {
      setEmailPrincipal(suivante?.email || "");
      setNotePrincipale(suivante?.note || "");
    }
  }

  return (
    <div className="space-y-2">
      <form onSubmit={soumettrePrincipal} className="flex items-end gap-2">
        <label className="text-xs text-slate-500 dark:text-slate-400 flex-1">
          E-mail (principal — utilisé par défaut pour l'envoi)
          <input
            type="email"
            value={emailPrincipal}
            onChange={(e) => setEmailPrincipal(e.target.value)}
            placeholder="contact@entreprise.fr"
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs text-slate-500 dark:text-slate-400 w-28">
          Note
          <input
            type="text"
            value={notePrincipale}
            onChange={(e) => setNotePrincipale(e.target.value)}
            placeholder="ex : RH"
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={enCours}
          className="rounded-lg bg-marine-800 hover:bg-marine-900 text-white text-xs font-medium px-3 py-[7px] disabled:opacity-40"
        >
          Enregistrer
        </button>
        {estAdminConnecte && contact.email && (
          <button
            type="button"
            onClick={retirerPrincipal}
            disabled={enCours}
            title="Supprimer cette adresse de la fiche"
            className="rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-medium px-2.5 py-[7px] hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
          >
            Supprimer
          </button>
        )}
      </form>

      {alternatifs.length > 0 && (
        <ul className="space-y-1">
          {alternatifs.map((alt) => (
            <li
              key={alt.id}
              className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-lg px-2.5 py-1.5"
            >
              <span className="text-slate-600 dark:text-slate-300 truncate">
                {alt.email}
                {alt.note ? ` — ${alt.note}` : ""}
              </span>
              <span className="flex gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => definirCommePrincipal(alt)}
                  className="rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2 py-0.5 hover:bg-amber-200 dark:hover:bg-amber-900"
                >
                  Principal
                </button>
                {estAdminConnecte && (
                  <button
                    type="button"
                    onClick={() => retirer(alt)}
                    className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 px-1"
                    title="Retirer cet e-mail"
                  >
                    ×
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <input
          type="email"
          placeholder="Nouvel e-mail (ex : rh@entreprise.fr)"
          value={nouvelEmail}
          onChange={(e) => setNouvelEmail(e.target.value)}
          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
        />
        <input
          type="text"
          placeholder="Note (ex : RH)"
          value={nouvelleNote}
          onChange={(e) => setNouvelleNote(e.target.value)}
          className="w-28 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
        />
        <button
          type="button"
          onClick={ajouter}
          disabled={!nouvelEmail.trim() || enCours}
          className="rounded-lg bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium px-3 py-1.5 disabled:opacity-40 whitespace-nowrap"
        >
          {enCours ? "Ajout…" : "+ Ajouter un e-mail"}
        </button>
      </div>

      {erreur && (
        <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-2.5 py-1.5">
          {erreur}
        </p>
      )}
    </div>
  );
}
