import { PlayerCard } from "../components/PlayerCard.js";

/**
 * Profil / Carte du joueur (route `/profil`). Coquille : on pose déjà la
 * `PlayerCard` (FIFA-like) avec des valeurs d'exemple ; le câblage sur la vraie
 * carte de l'API + le bouton « me faire réévaluer » sont le contenu de P6.5.
 */
export function ProfilPage() {
  return (
    <section className="page">
      <h1>Mon profil</h1>
      <PlayerCard
        pseudo="Ti Jo"
        position="MIL"
        noteGlobale={78}
        axes={{ vitesse: 82, technique: 80, passe: 76, defense: 70, physique: 74 }}
        fairPlay={90}
      />
      <p className="hint">La carte reflètera les données de l'API en P6.5.</p>
    </section>
  );
}
