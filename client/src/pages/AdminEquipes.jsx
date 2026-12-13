import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { formatDateHeure } from "../constants.js";
import SelecteurPersonne from "../components/SelecteurPersonne.jsx";

const CHAMPS_MAIL_VIDES = { smtpHost: "", smtpPort: "", imapHost: "", imapPort: "", user: "", password: "", from: "", replyTo: "" };

// Équipes (bureaux) — Cameroun, Paris, et les suivants : chaque équipe a son
// propre manager et son propre stock de fiches (voir server/src/equipes.js).
// La boîte mail d'une équipe est optionnelle et à deux niveaux :
//  - Alias seulement (From / Répondre à) : les mails partent toujours via la
//    boîte partagée du pôle, mais affichent une adresse personnalisée au
//    client (ex: paris@oeth-fiph.fr créé comme ALIAS côté OVH sur la boîte
//    partagée). Les réponses du client arrivent dans la boîte partagée.
//  - Vraie boîte séparée : en plus, un hôte/identifiant/mot de passe IMAP et
//    SMTP propres (la vraie boîte OVH de cette équipe) — les réponses du
//    client arrivent alors directement dans CETTE boîte, relevée séparément.
export default function AdminEquipes() {
  const [equipes, setEquipes] = useState(null);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [espaces, setEspaces] = useState([]);
  const [erreur, setErreur] = useState(null);

  function chargerEspaces() {
    fetch("/api/espaces/tous")
      .then((r) => (r.ok ? r.json() : []))
      .then(setEspaces)
      .catch(() => {});
  }

  function charger() {
    api
      .listEquipes()
      .then(setEquipes)
      .catch((e) => setErreur(e.message));
  }

  useEffect(() => {
    charger();
    api.listUtilisateurs().then(setUtilisateurs).catch(() => {});
    chargerEspaces();
    chargerDemandesSirene();
  }, []);

  // Demandes d'un manager pour importer un lot par Sirène (coût réel par
  // appel, voir server/src/importFichier.js) : ce manager n'a pas accès à
  // l'import Sirène lui-même, il ne peut qu'en demander l'autorisation ici.
  const [demandesSirene, setDemandesSirene] = useState([]);
  const [traitementDemande, setTraitementDemande] = useState(null);

  function chargerDemandesSirene() {
    api
      .listDemandesImportSirene()
      .then((d) => setDemandesSirene(d.demandes))
      .catch(() => {});
  }

  async function traiterDemande(id) {
    setTraitementDemande(id);
    try {
      await api.traiterDemandeImportSirene(id);
      chargerDemandesSirene();
    } finally {
      setTraitementDemande(null);
    }
  }

  const [nom, setNom] = useState("");
  const [espace, setEspace] = useState("oeth");
  const [managerId, setManagerId] = useState("");
  const [creation, setCreation] = useState(false);
  const [erreurCreation, setErreurCreation] = useState(null);

  async function creer(ev) {
    ev.preventDefault();
    if (!nom.trim()) return;
    setCreation(true);
    setErreurCreation(null);
    try {
      await api.creerEquipe({ nom: nom.trim(), espace, managerId: managerId || null });
      setNom("");
      setManagerId("");
      charger();
    } catch (e) {
      setErreurCreation(e.message);
    } finally {
      setCreation(false);
    }
  }

  async function modifier(id, patch) {
    try {
      await api.modifierEquipe(id, patch);
      charger();
    } catch (e) {
      setErreur(e.message);
    }
  }

  // Formulaire boîte mail ouvert pour une équipe : { id, champs }.
  const [mailOuvert, setMailOuvert] = useState(null);
  const [enregistrementMail, setEnregistrementMail] = useState(false);
  const [erreurMail, setErreurMail] = useState(null);

  function ouvrirMail(equipe) {
    setErreurMail(null);
    setMailOuvert({
      id: equipe.id,
      champs: {
        ...CHAMPS_MAIL_VIDES,
        user: equipe.mail?.user || "",
        from: equipe.mail?.from || "",
        replyTo: equipe.mail?.replyTo || "",
        smtpHost: equipe.mail?.smtpHost || "",
        smtpPort: equipe.mail?.smtpPort ? String(equipe.mail.smtpPort) : "",
        imapHost: equipe.mail?.imapHost || "",
        imapPort: equipe.mail?.imapPort ? String(equipe.mail.imapPort) : "",
        // Le mot de passe n'est jamais renvoyé par l'API (voir equipes.js) —
        // laissé vide ici, un champ vide à l'enregistrement garde celui déjà
        // enregistré côté serveur plutôt que de l'effacer.
      },
    });
  }

  async function enregistrerMail(id) {
    const c = mailOuvert.champs;
    if (!c.from.trim() && !c.user.trim()) {
      setErreurMail("Indiquez au moins une adresse d'expédition (From) ou un identifiant de boîte.");
      return;
    }
    setEnregistrementMail(true);
    setErreurMail(null);
    try {
      await api.definirMailEquipe(id, {
        smtpHost: c.smtpHost.trim(),
        smtpPort: c.smtpPort.trim() ? Number(c.smtpPort) : null,
        imapHost: c.imapHost.trim(),
        imapPort: c.imapPort.trim() ? Number(c.imapPort) : null,
        user: c.user.trim(),
        password: c.password, // laissé vide = inchangé côté serveur si l'équipe en a déjà un (voir note sous le formulaire)
        from: c.from.trim(),
        replyTo: c.replyTo.trim(),
      });
      setMailOuvert(null);
      charger();
    } catch (e) {
      setErreurMail(e.message);
    } finally {
      setEnregistrementMail(false);
    }
  }

  async function retirerMail(id) {
    if (!window.confirm("Retirer la boîte propre de cette équipe ? Elle retombera sur la boîte partagée du pôle.")) return;
    setEnregistrementMail(true);
    try {
      await api.definirMailEquipe(id, null);
      setMailOuvert(null);
      charger();
    } catch (e) {
      setErreurMail(e.message);
    } finally {
      setEnregistrementMail(false);
    }
  }

  // Boîte mail propre à un ESPACE (OETH/CEE — domaine dédié, ex : Eco Smart
  // France pour CEE), indépendante de celle d'une équipe : même formulaire,
  // même esprit (voir ouvrirMail/enregistrerMail ci-dessus et
  // server/src/espaces.js). Un espace n'a ni manager ni statut actif/inactif
  // ici — seulement son nom et sa boîte mail.
  const [mailEspaceOuvert, setMailEspaceOuvert] = useState(null);
  const [enregistrementMailEspace, setEnregistrementMailEspace] = useState(false);
  const [erreurMailEspace, setErreurMailEspace] = useState(null);

  function ouvrirMailEspace(esp) {
    setErreurMailEspace(null);
    setMailEspaceOuvert({
      id: esp.id,
      champs: {
        ...CHAMPS_MAIL_VIDES,
        user: esp.mail?.user || "",
        from: esp.mail?.from || "",
        replyTo: esp.mail?.replyTo || "",
        smtpHost: esp.mail?.smtpHost || "",
        smtpPort: esp.mail?.smtpPort ? String(esp.mail.smtpPort) : "",
        imapHost: esp.mail?.imapHost || "",
        imapPort: esp.mail?.imapPort ? String(esp.mail.imapPort) : "",
      },
    });
  }

  async function enregistrerMailEspace(id) {
    const c = mailEspaceOuvert.champs;
    if (!c.from.trim() && !c.user.trim()) {
      setErreurMailEspace("Indiquez au moins une adresse d'expédition (From) ou un identifiant de boîte.");
      return;
    }
    setEnregistrementMailEspace(true);
    setErreurMailEspace(null);
    try {
      await api.definirMailEspace(id, {
        smtpHost: c.smtpHost.trim(),
        smtpPort: c.smtpPort.trim() ? Number(c.smtpPort) : null,
        imapHost: c.imapHost.trim(),
        imapPort: c.imapPort.trim() ? Number(c.imapPort) : null,
        user: c.user.trim(),
        password: c.password,
        from: c.from.trim(),
        replyTo: c.replyTo.trim(),
      });
      setMailEspaceOuvert(null);
      chargerEspaces();
    } catch (e) {
      setErreurMailEspace(e.message);
    } finally {
      setEnregistrementMailEspace(false);
    }
  }

  async function retirerMailEspace(id) {
    if (!window.confirm("Retirer la boîte propre de cet espace ? Il retombera sur la boîte partagée.")) return;
    setEnregistrementMailEspace(true);
    try {
      await api.definirMailEspace(id, null);
      setMailEspaceOuvert(null);
      chargerEspaces();
    } catch (e) {
      setErreurMailEspace(e.message);
    } finally {
      setEnregistrementMailEspace(false);
    }
  }

  // Diagnostic « mails reçus manquants » (voir server/src/index.js, POST
  // /api/equipes/:id/diagnostiquer-mails) : relit la boîte propre de
  // l'équipe et rattache les fiches orphelines, sans jamais toucher à une
  // fiche d'une autre équipe.
  const [diagnosticEnCours, setDiagnosticEnCours] = useState(null);
  const [diagnosticResultat, setDiagnosticResultat] = useState(null);

  async function lancerDiagnostic(id) {
    setDiagnosticEnCours(id);
    setDiagnosticResultat(null);
    try {
      const r = await api.diagnostiquerMailsEquipe(id);
      setDiagnosticResultat({ equipeId: id, ...r });
    } catch (e) {
      setDiagnosticResultat({ equipeId: id, erreur: e.message });
    } finally {
      setDiagnosticEnCours(null);
    }
  }

  // Répartition en tournante des fiches SANS équipe (ex. un gros lot
  // importé) ENTRE PLUSIEURS équipes — distinct de « 👥 Distribuer des
  // fiches » (tableau de bord), qui donne des fiches à des PERSONNES (voir
  // server/src/distributionEquipes.js).
  const [apercuRepartition, setApercuRepartition] = useState(null);
  const [equipesChoisies, setEquipesChoisies] = useState([]);
  const [repartitionEnCours, setRepartitionEnCours] = useState(false);
  const [resultatRepartition, setResultatRepartition] = useState(null);
  const [erreurRepartition, setErreurRepartition] = useState(null);
  const [historiqueRepartitions, setHistoriqueRepartitions] = useState([]);
  const [annulationEnCours, setAnnulationEnCours] = useState(null);

  function chargerApercuRepartition() {
    fetch("/api/equipes/distribuer/apercu")
      .then((r) => (r.ok ? r.json() : null))
      .then(setApercuRepartition)
      .catch(() => {});
  }

  function chargerHistoriqueRepartitions() {
    fetch("/api/equipes/distributions")
      .then((r) => (r.ok ? r.json() : []))
      .then(setHistoriqueRepartitions)
      .catch(() => {});
  }

  useEffect(() => {
    chargerApercuRepartition();
    chargerHistoriqueRepartitions();
  }, []);

  function basculerEquipeChoisie(id) {
    setEquipesChoisies((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }

  async function lancerRepartition() {
    if (equipesChoisies.length < 2) return setErreurRepartition("Choisissez au moins deux équipes.");
    const total = apercuRepartition?.total || 0;
    if (
      !window.confirm(
        `Répartir ${total} fiche${total > 1 ? "s" : ""} sans équipe, en tournante, entre ${equipesChoisies.length} équipes ?`
      )
    )
      return;
    setRepartitionEnCours(true);
    setErreurRepartition(null);
    setResultatRepartition(null);
    try {
      const res = await fetch("/api/equipes/distribuer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equipeIds: equipesChoisies }),
      });
      const donnees = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(donnees.error || `Erreur HTTP ${res.status}`);
      setResultatRepartition(donnees);
      chargerApercuRepartition();
      chargerHistoriqueRepartitions();
    } catch (e) {
      setErreurRepartition(e.message);
    } finally {
      setRepartitionEnCours(false);
    }
  }

  async function annulerRepartition(id) {
    if (
      !window.confirm("Annuler cette répartition ? Les fiches non retouchées depuis reviendront à leur équipe d'avant (ou sans équipe).")
    )
      return;
    setAnnulationEnCours(id);
    try {
      const res = await fetch("/api/equipes/distributions/annuler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const donnees = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(donnees.error || `Erreur HTTP ${res.status}`);
      setErreurRepartition(null);
      chargerApercuRepartition();
      chargerHistoriqueRepartitions();
    } catch (e) {
      setErreurRepartition(e.message);
    } finally {
      setAnnulationEnCours(null);
    }
  }

  const nomEspace = (id) => espaces.find((e) => e.id === id)?.nom || id;
  const nomUtilisateur = (id) => {
    const u = utilisateurs.find((x) => x.id === id);
    return u ? u.prenom || u.email : null;
  };
  const managersDisponibles = utilisateurs.filter((u) => u.statut === "valide");

  return (
    <div className="min-h-screen">
      <div className="bandeau-tricolore">
        <span className="bg-marine-800" />
        <span className="bg-white" />
        <span className="bg-red-700" />
      </div>
      <div className="p-6 max-w-[1300px] mx-auto">
        <Link to="/" className="text-sm text-marine-700 dark:text-marine-300 hover:underline">
          &larr; Retour au tableau de bord
        </Link>
        <nav className="flex items-center gap-3 mt-2 text-xs">
          <Link to="/admin/utilisateurs" className="text-slate-400 dark:text-slate-500 hover:text-marine-700 dark:hover:text-marine-300 hover:underline">
            Gestion des accès
          </Link>
          <span className="font-semibold text-slate-600 dark:text-slate-300">Équipes</span>
          <Link to="/admin/espaces" className="text-slate-400 dark:text-slate-500 hover:text-marine-700 dark:hover:text-marine-300 hover:underline">
            Espaces
          </Link>
        </nav>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-3 mb-1">Gestion des équipes</h1>
        <p className="text-xs text-slate-400 dark:text-slate-500 mb-6">
          Un bureau (Cameroun, Paris…) = une équipe. Son manager voit toutes ses fiches, ses agents n'y voient que les
          leurs. Attribuez l'équipe de chaque compte depuis la page « Gestion des accès ».
        </p>

        {demandesSirene.length > 0 && (
          <div className="mb-8 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-4">
            <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-200 mb-2">
              🔔 Demandes d'import par Sirène en attente ({demandesSirene.length})
            </h2>
            <ul className="space-y-2">
              {demandesSirene.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900 dark:text-amber-100">
                  <span>
                    <strong>{d.managerNom}</strong> (équipe {d.equipeNom || "—"}) — {formatDateHeure(d.dateCreation)}
                  </span>
                  <button
                    type="button"
                    onClick={() => traiterDemande(d.id)}
                    disabled={traitementDemande === d.id}
                    className="rounded-lg border border-amber-400 text-amber-800 dark:text-amber-200 text-xs px-2.5 py-1 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-40"
                  >
                    {traitementDemande === d.id ? "…" : "Marquer comme traitée"}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">
              Faites l'import vous-même depuis le tableau de bord (« + Importer un lot d'entreprises »), puis marquez la
              demande comme traitée.
            </p>
          </div>
        )}

        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100 mb-1">Boîte mail par espace</h2>
        <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
          Adresse d'envoi dédiée par ligne d'activité (ex : un domaine propre pour CEE, séparé de la boîte partagée du
          pôle OETH). Tant qu'aucune boîte n'est configurée ici, tous les espaces envoient depuis la boîte partagée.
          À renseigner une fois le nom de domaine acheté et vérifié chez le fournisseur d'envoi.
        </p>
        <div className="mb-8 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide">
                <th className="px-4 py-3 text-left">Espace</th>
                <th className="px-4 py-3 text-left">Boîte mail</th>
                <th className="px-4 py-3 text-left">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {espaces.map((esp) => (
                <Fragment key={esp.id}>
                  <tr>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100">{esp.nom}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
                          esp.mail?.configuree
                            ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                            : "bg-slate-100 text-slate-500 border-slate-300"
                        }`}
                      >
                        {esp.mail?.configuree ? `Propre (${esp.mail.from || esp.mail.user})` : "Boîte partagée"}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        onClick={() => (mailEspaceOuvert?.id === esp.id ? setMailEspaceOuvert(null) : ouvrirMailEspace(esp))}
                        className="text-xs text-marine-700 dark:text-marine-300 hover:underline"
                      >
                        {mailEspaceOuvert?.id === esp.id ? "Fermer" : "Boîte mail…"}
                      </button>
                    </td>
                  </tr>
                  {mailEspaceOuvert?.id === esp.id && (
                    <tr className="bg-slate-50 dark:bg-slate-900">
                      <td colSpan={3} className="px-4 py-4">
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                          Deux usages possibles, aux mêmes champs : renseignez seulement <b>From</b> (et éventuellement
                          Répondre à) pour un simple alias sur la boîte partagée ; renseignez en plus l'hôte/l'identifiant/le
                          mot de passe IMAP+SMTP pour une vraie boîte séparée sur le domaine dédié (les réponses du client
                          arrivent alors directement dans cette boîte-là, relevée séparément).
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            From (adresse affichée)
                            <input
                              type="email"
                              placeholder="contact@ecosmartfrance.fr"
                              value={mailEspaceOuvert.champs.from}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, from: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Répondre à (optionnel)
                            <input
                              type="email"
                              placeholder="= From si vide"
                              value={mailEspaceOuvert.champs.replyTo}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, replyTo: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Identifiant de boîte (SMTP/IMAP)
                            <input
                              type="text"
                              placeholder="contact@ecosmartfrance.fr"
                              value={mailEspaceOuvert.champs.user}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, user: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Mot de passe de la boîte
                            <input
                              type="password"
                              autoComplete="new-password"
                              placeholder={esp.mail?.configuree ? "Laisser vide = inchangé" : ""}
                              value={mailEspaceOuvert.champs.password}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, password: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Hôte SMTP (envoi)
                            <input
                              type="text"
                              placeholder="smtp.resend.com ou pro1.mail.ovh.net"
                              value={mailEspaceOuvert.champs.smtpHost}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, smtpHost: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Port SMTP
                            <input
                              type="number"
                              placeholder="587"
                              value={mailEspaceOuvert.champs.smtpPort}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, smtpPort: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Hôte IMAP (réception)
                            <input
                              type="text"
                              placeholder="pro1.mail.ovh.net"
                              value={mailEspaceOuvert.champs.imapHost}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, imapHost: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                          <label className="block text-xs text-slate-500 dark:text-slate-400">
                            Port IMAP
                            <input
                              type="number"
                              placeholder="993"
                              value={mailEspaceOuvert.champs.imapPort}
                              onChange={(e) => setMailEspaceOuvert((m) => ({ ...m, champs: { ...m.champs, imapPort: e.target.value } }))}
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                            />
                          </label>
                        </div>
                        {erreurMailEspace && <p className="text-xs text-red-600 dark:text-red-400 mt-2">{erreurMailEspace}</p>}
                        <div className="flex items-center gap-3 mt-3">
                          <button
                            onClick={() => enregistrerMailEspace(esp.id)}
                            disabled={enregistrementMailEspace}
                            className="rounded-lg bg-marine-800 hover:bg-marine-900 dark:bg-marine-200 dark:hover:bg-marine-300 text-white dark:text-marine-900 text-xs font-medium px-3 py-1.5 disabled:opacity-40"
                          >
                            Enregistrer
                          </button>
                          {esp.mail?.configuree && (
                            <button
                              onClick={() => retirerMailEspace(esp.id)}
                              disabled={enregistrementMailEspace}
                              className="text-xs text-red-600 dark:text-red-400 hover:underline disabled:opacity-40"
                            >
                              Retirer la boîte propre (revenir au partagé)
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {espaces.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">
                    Chargement…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {erreur && (
          <div className="mb-4 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 px-4 py-3 text-sm">
            {erreur}
          </div>
        )}

        <form
          onSubmit={creer}
          className="mb-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-4 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">+ Nouvelle équipe</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              Nom
              <input
                type="text"
                required
                placeholder="Bureau de Paris"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                className="mt-1 w-56 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              Espace (ligne d'activité)
              <select
                value={espace}
                onChange={(e) => setEspace(e.target.value)}
                className="mt-1 block rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm"
              >
                {espaces.length ? (
                  espaces.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nom}
                    </option>
                  ))
                ) : (
                  <option value="oeth">OETH</option>
                )}
              </select>
            </label>
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              Manager (optionnel)
              <SelecteurPersonne
                personnes={managersDisponibles}
                valeur={managerId}
                onChange={setManagerId}
                optionsSpeciales={[{ valeur: "", label: "À définir plus tard" }]}
                placeholder="À définir plus tard"
                titre="Rechercher le manager par son nom"
                className="mt-1 w-56 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={creation || !nom.trim()}
              className="rounded-lg bg-marine-800 hover:bg-marine-900 dark:bg-marine-200 dark:hover:bg-marine-300 text-white dark:text-marine-900 text-sm font-medium px-4 py-2 disabled:opacity-40"
            >
              {creation ? "Création…" : "Créer l'équipe"}
            </button>
          </div>
          {erreurCreation && <p className="text-sm text-red-600 dark:text-red-400">{erreurCreation}</p>}
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Le manager doit aussi avoir le rôle « Manager » — à faire depuis « Gestion des accès ». Le rôle seul ne
            lui donne accès qu'à sa propre équipe : il doit y être lui-même rattaché.
          </p>
        </form>

        <div className="mb-8 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">📬 Répartir les fiches sans équipe</h2>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Pour un gros lot importé sans équipe (ex. une campagne envoyée à plusieurs milliers de fiches) : réparti en
            tournante entre les équipes choisies, pour que chaque équipe lance sa propre campagne sur sa part et que
            les réponses de ses clients reviennent directement sur sa propre boîte mail.
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {apercuRepartition ? (
              <>
                <strong>{apercuRepartition.total}</strong> fiche{apercuRepartition.total > 1 ? "s" : ""} sans équipe dans
                cet espace.
              </>
            ) : (
              "Chargement…"
            )}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(apercuRepartition?.equipes || []).map((e) => {
              const actif = equipesChoisies.includes(e.id);
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => basculerEquipeChoisie(e.id)}
                  className={`rounded-full border px-2.5 py-1 text-xs transition ${
                    actif
                      ? "border-marine-500 bg-marine-100 text-marine-800 dark:bg-marine-900/50 dark:text-marine-200"
                      : "border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  {actif ? "✓ " : ""}
                  {e.nom}
                </button>
              );
            })}
            {apercuRepartition && apercuRepartition.equipes.length === 0 && (
              <span className="text-xs text-slate-400">Créez d'abord au moins deux équipes actives ci-dessous.</span>
            )}
          </div>
          <button
            type="button"
            onClick={lancerRepartition}
            disabled={repartitionEnCours || equipesChoisies.length < 2 || !apercuRepartition?.total}
            className="rounded-lg bg-marine-700 hover:bg-marine-800 text-white text-sm font-medium px-4 py-2 disabled:opacity-40"
          >
            {repartitionEnCours ? "Répartition…" : "Répartir en tournante"}
          </button>
          {erreurRepartition && <p className="text-xs text-red-600 dark:text-red-400">{erreurRepartition}</p>}
          {resultatRepartition && (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">
              ✓ {resultatRepartition.total} fiche{resultatRepartition.total > 1 ? "s" : ""} réparties :{" "}
              {resultatRepartition.repartition.map((r) => `${r.nom} (${r.total})`).join(", ")}.
            </p>
          )}

          {historiqueRepartitions.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-slate-500 dark:text-slate-400">Historique des répartitions</summary>
              <ul className="mt-2 space-y-1.5">
                {historiqueRepartitions.map((lot) => (
                  <li key={lot.id} className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                    <span>
                      {formatDateHeure(lot.date)} par {lot.par} — {lot.total} fiche{lot.total > 1 ? "s" : ""} (
                      {lot.equipes.map((e) => `${e.nom} ${e.nb}`).join(", ")})
                    </span>
                    {lot.annulables > 0 ? (
                      <button
                        type="button"
                        onClick={() => annulerRepartition(lot.id)}
                        disabled={annulationEnCours === lot.id}
                        className="text-red-600 dark:text-red-400 hover:underline disabled:opacity-40"
                      >
                        {annulationEnCours === lot.id
                          ? "Annulation…"
                          : `Annuler (${lot.annulables} encore annulable${lot.annulables > 1 ? "s" : ""})`}
                      </button>
                    ) : (
                      <span className="text-slate-400">plus annulable</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        {!equipes ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Chargement…</p>
        ) : (
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide">
                  <th className="px-4 py-3 text-left">Équipe</th>
                  <th className="px-4 py-3 text-left">Espace</th>
                  <th className="px-4 py-3 text-left">Manager</th>
                  <th className="px-4 py-3 text-left">Boîte mail</th>
                  <th className="px-4 py-3 text-left">Statut</th>
                  <th className="px-4 py-3 text-left">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {equipes.map((eq) => (
                  <Fragment key={eq.id}>
                    <tr>
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100">{eq.nom}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{nomEspace(eq.espace)}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <SelecteurPersonne
                          personnes={managersDisponibles}
                          valeur={eq.managerId || ""}
                          onChange={(id) => modifier(eq.id, { managerId: id || null })}
                          optionsSpeciales={[{ valeur: "", label: "Aucun" }]}
                          placeholder="Aucun"
                          titre="Rechercher le manager par son nom"
                          className="px-2 py-1 text-xs max-w-[180px]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold border ${
                            eq.mail?.configuree
                              ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                              : "bg-slate-100 text-slate-500 border-slate-300"
                          }`}
                        >
                          {eq.mail?.configuree ? `Propre (${eq.mail.from || eq.mail.user})` : "Boîte partagée"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => modifier(eq.id, { actif: !eq.actif })}
                          className={`text-xs font-medium hover:underline ${
                            eq.actif ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"
                          }`}
                        >
                          {eq.actif ? "Active" : "Désactivée"}
                        </button>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          onClick={() => (mailOuvert?.id === eq.id ? setMailOuvert(null) : ouvrirMail(eq))}
                          className="text-xs text-marine-700 dark:text-marine-300 hover:underline"
                        >
                          {mailOuvert?.id === eq.id ? "Fermer" : "Boîte mail…"}
                        </button>
                        {eq.mail?.configuree && (
                          <button
                            onClick={() => lancerDiagnostic(eq.id)}
                            disabled={diagnosticEnCours === eq.id}
                            className="ml-3 text-xs text-marine-700 dark:text-marine-300 hover:underline disabled:opacity-40"
                            title="Relit la boîte de l'équipe et rattache les fiches orphelines (sans équipe ni agent) qui expliquent des mails reçus invisibles pour le manager."
                          >
                            {diagnosticEnCours === eq.id ? "Diagnostic en cours…" : "🔍 Diagnostiquer les mails reçus"}
                          </button>
                        )}
                      </td>
                    </tr>
                    {diagnosticResultat?.equipeId === eq.id && (
                      <tr className="bg-slate-50 dark:bg-slate-900">
                        <td colSpan={6} className="px-4 py-4 text-sm">
                          {diagnosticResultat.erreur ? (
                            <p className="text-red-600 dark:text-red-400">{diagnosticResultat.erreur}</p>
                          ) : (
                            <>
                              <p className="text-slate-700 dark:text-slate-200 mb-2">
                                Sur les 3 derniers mois, boîte « {diagnosticResultat.equipeNom} » :{" "}
                                <strong className="text-emerald-700 dark:text-emerald-400">
                                  {diagnosticResultat.compteurs.visible} déjà visibles
                                </strong>{" "}
                                par le manager
                                {diagnosticResultat.compteurs.orpheline > 0 && (
                                  <>
                                    {" "}
                                    ·{" "}
                                    <strong className="text-emerald-700 dark:text-emerald-400">
                                      {diagnosticResultat.compteurs.orpheline} rattaché
                                      {diagnosticResultat.compteurs.orpheline > 1 ? "s" : ""} à cette équipe à l'instant
                                    </strong>{" "}
                                    (fiches orphelines, sans équipe ni agent)
                                  </>
                                )}
                                {diagnosticResultat.compteurs.autre_equipe > 0 && (
                                  <> · {diagnosticResultat.compteurs.autre_equipe} appartiennent à une autre équipe (non touchées)</>
                                )}
                                {diagnosticResultat.compteurs.archivee > 0 && (
                                  <> · {diagnosticResultat.compteurs.archivee} sur une fiche archivée (jamais listée en Boîte mail)</>
                                )}
                                {diagnosticResultat.compteurs.sans_fiche > 0 && (
                                  <> · {diagnosticResultat.compteurs.sans_fiche} sans fiche correspondante</>
                                )}
                                .
                              </p>
                              {diagnosticResultat.fichesAttribuees?.length > 0 && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Fiches rattachées : {diagnosticResultat.fichesAttribuees.map((f) => f.nom).join(", ")}.
                                </p>
                              )}
                              {diagnosticResultat.fichesAutreEquipe?.length > 0 && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                  Fiches d'une autre équipe (à vérifier à la main si besoin) :{" "}
                                  {diagnosticResultat.fichesAutreEquipe.map((f) => `${f.nom} (${f.agent || "sans agent"})`).join(", ")}.
                                </p>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                    {mailOuvert?.id === eq.id && (
                      <tr className="bg-slate-50 dark:bg-slate-900">
                        <td colSpan={6} className="px-4 py-4">
                          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                            Deux usages possibles, aux mêmes champs : renseignez seulement <b>From</b> (et éventuellement
                            Répondre à) pour un simple ALIAS OVH sur la boîte partagée (ex : {nomUtilisateur(eq.managerId) || "le manager"}
                            &nbsp;garde une adresse personnalisée, mais les réponses du client arrivent dans la boîte du pôle) ;
                            renseignez en plus l'hôte/l'identifiant/le mot de passe IMAP+SMTP pour une VRAIE boîte séparée
                            (les réponses du client arrivent alors directement dans cette boîte-là, relevée séparément).
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              From (adresse affichée)
                              <input
                                type="email"
                                placeholder="paris@oeth-fiph.fr"
                                value={mailOuvert.champs.from}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, from: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Répondre à (optionnel)
                              <input
                                type="email"
                                placeholder="= From si vide"
                                value={mailOuvert.champs.replyTo}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, replyTo: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Identifiant de boîte (SMTP/IMAP)
                              <input
                                type="text"
                                placeholder="paris@oeth-fiph.fr"
                                value={mailOuvert.champs.user}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, user: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Mot de passe de la boîte
                              <input
                                type="password"
                                autoComplete="new-password"
                                placeholder={eq.mail?.configuree ? "Laisser vide = inchangé" : ""}
                                value={mailOuvert.champs.password}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, password: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Hôte SMTP (envoi)
                              <input
                                type="text"
                                placeholder="pro1.mail.ovh.net"
                                value={mailOuvert.champs.smtpHost}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, smtpHost: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Port SMTP
                              <input
                                type="number"
                                placeholder="587"
                                value={mailOuvert.champs.smtpPort}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, smtpPort: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Hôte IMAP (réception)
                              <input
                                type="text"
                                placeholder="pro1.mail.ovh.net"
                                value={mailOuvert.champs.imapHost}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, imapHost: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                            <label className="block text-xs text-slate-500 dark:text-slate-400">
                              Port IMAP
                              <input
                                type="number"
                                placeholder="993"
                                value={mailOuvert.champs.imapPort}
                                onChange={(e) => setMailOuvert((m) => ({ ...m, champs: { ...m.champs, imapPort: e.target.value } }))}
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 text-sm"
                              />
                            </label>
                          </div>
                          {erreurMail && <p className="text-xs text-red-600 dark:text-red-400 mt-2">{erreurMail}</p>}
                          <div className="flex items-center gap-3 mt-3">
                            <button
                              onClick={() => enregistrerMail(eq.id)}
                              disabled={enregistrementMail}
                              className="rounded-lg bg-marine-800 hover:bg-marine-900 dark:bg-marine-200 dark:hover:bg-marine-300 text-white dark:text-marine-900 text-xs font-medium px-3 py-1.5 disabled:opacity-40"
                            >
                              Enregistrer
                            </button>
                            {eq.mail?.configuree && (
                              <button
                                onClick={() => retirerMail(eq.id)}
                                disabled={enregistrementMail}
                                className="text-xs text-red-600 dark:text-red-400 hover:underline disabled:opacity-40"
                              >
                                Retirer la boîte propre (revenir au partagé)
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {equipes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400 dark:text-slate-500">
                      Aucune équipe pour l'instant.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
