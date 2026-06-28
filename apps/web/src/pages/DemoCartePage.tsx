import { PlayerCard } from "../components/PlayerCard.js";

/**
 * Page de démonstration de la carte joueur (route `/demo/carte`, **DEV uniquement**
 * — la route n'est montée que si `import.meta.env.DEV`, cf. App.tsx). Elle existe
 * pour VOIR l'élément signature enrichi (états calibré / en calibration) sans
 * dépendre d'une session authentifiée. Sert aussi de référence de design vivante.
 */
export function DemoCartePage() {
  return (
    <section className="page">
      <h1>Démo — carte joueur</h1>
      <p className="hint">
        Aperçu de l'élément signature (calibrée vs en calibration). Page de
        développement, non incluse dans le build de production.
      </p>
      <div className="demo-cartes">
        <PlayerCard
          pseudo="Ti Jo"
          noteGlobale={78}
          position="MIL"
          axes={{ vitesse: 82, technique: 80, passe: 76, defense: 70, physique: 74 }}
          fairPlay={90}
        />
        <PlayerCard
          pseudo="Kévin"
          noteGlobale={64}
          position="ATT"
          axes={{ vitesse: 71, technique: 60, passe: 58, defense: 49, physique: 67 }}
          fairPlay={72}
          enCalibration
        />
      </div>
    </section>
  );
}
