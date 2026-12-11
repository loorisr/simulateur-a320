interface HelpProps {
  open: boolean;
  onClose: () => void;
}

const KEYS = [
  ['↑ / ↓ ou W / S', 'Tangage (assiette / vitesse verticale)'],
  ['← / → ou A / D', 'Roulis (inclinaison), braquage au sol'],
  ['Page ↑ / +', 'Augmenter la poussée'],
  ['Page ↓ / −', 'Réduire la poussée'],
  ['F / Maj+F', 'Sortir / rentrer un cran de volets'],
  ['G', 'Train d’atterrissage'],
  ['X', 'Aérofreins'],
  ['R', 'Inverseurs de poussée (au sol)'],
  ['B (maintenu)', 'Freins'],
  ['Espace', 'TOGA (décollage / remise des gaz)'],
  ['Z', 'Déconnecter l’AP'],
  ['T', 'A/THR on/off'],
  ['L', 'Afficher/masquer l’ILS sur le ND'],
  ['V', 'Carte plein écran (Leaflet)'],
  ['O', 'Panneau overhead / systèmes'],
  ['K', 'Check-list interactive du vol complet'],
  ['P', 'Pause'],
  ['1 / 2 / 4 / 8', 'Vitesse de simulation ×1, ×2, ×4, ×8'],
  ['H', 'Cette aide'],
];

export function HelpOverlay({ open, onClose }: HelpProps) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="help-modal" onClick={(e) => e.stopPropagation()}>
        <div className="help-head">
          <div>
            <h2>A320 IFR Trainer</h2>
            <p>Un simulateur de cockpit procédural dans le navigateur.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer">✕</button>
        </div>

        <div className="help-grid">
          <div>
            <h3>Premier vol (scénario Décollage)</h3>
            <ol>
              <li>Poussez les manettes sur <b>TOGA</b> (bouton ou Espace) : le parking brake se relâche.</li>
              <li>À <b>VR</b>, tirez doucement le sidestick (↑ ou W) pour décoller.</li>
              <li>Au-dessus de 500 ft, engagez <b>AP1</b> puis poussez le bouton ALT pour une montée managée. Poussez HDG pour passer en <b>NAV</b>.</li>
              <li>Activez <b>A/THR</b> pour tenir la vitesse managée.</li>
              <li>Réglez l’altitude de descente au FCU, puis laissez le FMGC déclencher la descente au T/D.</li>
              <li>Pour l’approche : réglez la piste au MCDU (INIT / ARR RWY) ou utilisez le scénario ILS, puis <b>APPR</b>.</li>
            </ol>
          </div>
          <div>
            <h3>FCU : pousser / tirer</h3>
            <p>
              Clic sur une fenêtre = <b>pousser</b> (mode managé). Clic droit = <b>tirer</b> (mode sélecté).
              La molette ou les boutons −/+ règlent la valeur. Les boutons sous chaque fenêtre font la même chose.
            </p>
            <h3>MCDU</h3>
            <p>
              Tapez dans le scratchpad (ou avec le clavier affiché), puis cliquez sur un LSK ‹ / ›.
              F-PLN : tapez un identifiant puis LSK gauche pour l’insérer, ou LSK droit pour un DIRECT TO.
              Tapez <b>DEL</b> puis LSK gauche pour supprimer un point.
            </p>
            <h3>Scénarios</h3>
            <p>
              Le scénario <b>Croisière</b> montre le guidage NAV/ALT et déclenche automatiquement la descente
              managée au T/D. Le scénario <b>Approche ILS</b> démarre à 10 NM du 26L de Roissy, APPR couplé.
            </p>
          </div>
        </div>

        <h3>Commandes</h3>
        <div className="keys-grid">
          {KEYS.map(([k, v]) => (
            <div className="key-row" key={k}>
              <kbd>{k}</kbd>
              <span>{v}</span>
            </div>
          ))}
        </div>

        <div className="help-foot">
          <span>Données de navigation : OurAirports (domaine public). Fréquences ILS de démonstration.</span>
          <button type="button" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  );
}
