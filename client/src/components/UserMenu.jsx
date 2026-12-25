import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import { estAdmin, estManager } from "../roles.js";
import { useIdentiteActuelle } from "../identite.js";
import { useEspaces } from "../espace.js";
import { useSupervision } from "../SupervisionContext.jsx";
import { usePresence } from "../PresenceContext.jsx";
import { api } from "../api.js";
import NotificationCenter from "./NotificationCenter.jsx";
import MonCompte from "./MonCompte.jsx";
import SelecteurPersonne from "./SelecteurPersonne.jsx";

// Widget de profil + bascule clair/sombre, en haut à droite du tableau de
// bord. L'accès à cette page exige déjà une session valide (RequireAuth),
// donc l'identité vient normalement toujours de la session réelle ; le repli
// sur l'identité de démonstration (agent.js, via useIdentiteActuelle) ne sert
// que de filet de sécurité.
export default function UserMenu({ theme, onBasculerTheme }) {
  const { utilisateur } = useAuth();
  const identite = useIdentiteActuelle();
  const { estAcademtrade } = useEspaces();
  const { agentSupervise, setAgentSupervise } = useSupervision();
  const { enPause } = usePresence();
  const [agents, setAgents] = useState([]);

  useEffect(() => {
    if (!estAdmin(utilisateur)) return;
    api
      .listUtilisateurs()
      .then((liste) => setAgents(liste.filter((u) => u.statut === "valide" && u.id !== utilisateur.id)))
      .catch(() => {});
  }, [utilisateur]);

  const [monCompteOuvert, setMonCompteOuvert] = useState(false);
  const initiales = `${identite.prenom?.[0] || "?"}${identite.nom?.[0] || ""}`.toUpperCase();

  async function deconnecter() {
    await api.deconnexion().catch(() => {});
    window.location.href = "/connexion";
  }

  function choisirAgentSupervise(id) {
    if (!id) {
      setAgentSupervise(null);
      return;
    }
    const agent = agents.find((a) => a.id === id);
    if (agent) setAgentSupervise({ id: agent.id, prenom: agent.prenom, email: agent.email });
  }

  return (
    // flex-wrap : sur téléphone, les boutons passent à la ligne au lieu
    // d'élargir la page (ce qui décalait le panneau des outils de vente).
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      {estAdmin(utilisateur) && (
        <>
          <SelecteurPersonne
            personnes={agents}
            valeur={agentSupervise?.id || ""}
            onChange={choisirAgentSupervise}
            // Toujours en tête : son propre compte, à son nom — affiché dans le
            // bouton quand on est sur son compte, et un clic pour y revenir
            // depuis le compte d'un agent.
            optionsSpeciales={[
              { valeur: "", label: `👤 Mon compte (${utilisateur?.prenom || utilisateur?.email || "moi"})` },
            ]}
            placeholder="Voir le compte de…"
            titre="Mode Manager : choisir un agent pour voir son compte — « Mon compte » pour revenir au vôtre"
            className="text-sm rounded-full px-3 py-1.5 max-w-[200px]"
          />

          <Link
            to="/admin/utilisateurs"
            title="Gérer les accès agents/administrateurs"
            className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5 shrink-0">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
            </svg>
            Gestion des accès
          </Link>

          <Link
            to="/admin/equipes"
            title="Créer les équipes (bureaux), leur manager et leur boîte mail"
            className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            🏢 Équipes
          </Link>

          <Link
            to="/admin/espaces"
            title="Créer de nouvelles lignes d'activité (espaces), chacune avec sa propre porte d'entrée"
            className="flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
          >
            🧩 Espaces
          </Link>

          {utilisateur?.role === "super_admin" && (
            <Link
              to="/supervision"
              title="Journal d'activité de l'équipe et conversations du chat"
              className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
            >
              🛡 Supervision
            </Link>
          )}
          {utilisateur?.role === "super_admin" && (
            <Link
              to="/campagnes"
              title="Envoyer un modèle de mail à toute une cible, au rythme d'une montée en charge progressive"
              className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
            >
              📨 Campagnes
            </Link>
          )}
          {utilisateur?.role === "super_admin" && (
            <Link
              to="/contrats"
              title="Signature électronique des contrats"
              className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
            >
              ✍️ Contrats
            </Link>
          )}
        </>
      )}

      {(estAdmin(utilisateur) || estManager(utilisateur)) && (
        <Link
          to="/kpis-equipe"
          title="Présence et temps de travail de toute l'équipe"
          className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
        >
          👥 KPIs équipe
        </Link>
      )}
      {/* Admin : déjà "Gestion des accès" (tout le monde) — ce lien court
          n'est utile qu'à un manager, limité à sa propre équipe. */}
      {estManager(utilisateur) && !estAdmin(utilisateur) && (
        <Link
          to="/mon-equipe"
          title="Les membres de votre équipe"
          className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
        >
          👥 Mon équipe
        </Link>
      )}

      <Link
        to="/boite-mail"
        title="Tous les e-mails envoyés et reçus, sans quitter le CRM"
        className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
      >
        📬 Boîte mail
      </Link>

      {/* Campagnes personnelles : accessible à tout compte, cantonné par le
          serveur à ses propres fiches assignées (voir MesCampagnes.jsx) —
          différent de "📨 Campagnes" ci-dessus (super-admin, sans
          restriction) et de la section du même nom dans "Mon équipe"
          (manager, cantonnée à toute l'équipe). */}
      <Link
        to="/mes-campagnes"
        title="Envoyer un modèle de mail à vos propres fiches assignées"
        className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
      >
        📨 Campagne
      </Link>

      {estAcademtrade && (
        <Link
          to="/clients-academtrade"
          title="Comptes clients AcademTrade : positions, paiement, demandes de retrait"
          className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
        >
          📈 Clients AcademTrade
        </Link>
      )}

      <Link
        to="/mes-kpis"
        title="Mon temps de travail et mon taux de présence"
        className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
      >
        📊 Mes KPIs
      </Link>

      <NotificationCenter />

      <button
        onClick={onBasculerTheme}
        title={theme === "sombre" ? "Passer en mode clair" : "Passer en mode sombre"}
        className="w-9 h-9 rounded-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-700 transition"
      >
        {theme === "sombre" ? "☀️" : "🌙"}
      </button>

      {monCompteOuvert && <MonCompte onFermer={() => setMonCompteOuvert(false)} />}
      {/* Clic sur son nom : « Mon compte » (nom, e-mail, mot de passe). */}
      <button
        type="button"
        onClick={() => setMonCompteOuvert(true)}
        title="Mon compte : modifier mon nom, mon adresse e-mail ou mon mot de passe"
        className="flex items-center gap-2.5 pl-1 pr-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
      >
        <div className="relative shrink-0">
          <div className="w-8 h-8 rounded-full bg-marine-800 dark:bg-marine-200 text-white dark:text-marine-900 flex items-center justify-center text-xs font-bold">
            {initiales}
          </div>
          <span
            title={enPause ? "En pause (inactivité)" : "En ligne"}
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-800 ${
              enPause ? "bg-amber-400" : "bg-emerald-500"
            }`}
          />
        </div>
        <div className="leading-tight text-left hidden sm:block">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {identite.prenom} {identite.nom}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            {identite.role} · {identite.bureau}
          </p>
        </div>
      </button>

      <button
        onClick={deconnecter}
        title="Se déconnecter"
        className="text-sm font-medium text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600 rounded-full px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
      >
        Se déconnecter
      </button>
    </div>
  );
}
