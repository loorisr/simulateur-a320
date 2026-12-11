# Plan v3 — montée en réalisme A320

## Sources de référence

- Documentation FlyByWire A32NX, briefing Flight Deck, ECAM E/WD et SD ;
- A320-family (legoboyvdlp), comportement systèmes/overhead/ECAM ;
- AIP France / SIA et sources publiques pour les fréquences ;
- Ces sources servent de référence comportementale. Aucun code GPL ni asset Airbus propriétaire n'est copié.

## Déjà en place (v2)

- Cockpit CSS/SVG, glareshield FCU/EFIS, PFD/ND/ECAM/MCDU, piédestal.
- Overhead A320, 13 pages SD, synoptiques SVG interactifs.
- Moteurs ×2, carburant, huile, packs, pressurisation, hydraulique, freins, inverseurs.
- Feux moteur/APU, fumée cargo + halon, glissières et EVAC animée.
- SID/STAR de démonstration, autoland, vol complet LFBO → LFPG.
- 119 tests, build et déploiement GitHub Pages.

## Jalons v3 réalisés

- **Électrique secours** : RAT manuelle/auto, générateur d’urgence, AC/DC ESS, onduleur statique, délestage, batteries 23 Ah avec décharge/recharge ; RAT→hydraulique BLUE.
- **Hydraulique/air** : fuites G/B/Y avec quantités réservoirs, accumulateur freins, fuites bleed A/B, surchauffe duct, antigivre voilure/moteurs avec pénalité carburant.
- **Moteurs** : HOT/HUNG start, limite N1 redline, quantité d’huile, alertes EGT/OIL/VIB.
- **ECAM procédural** : touches CLR/RCL/STS/EMER CANC/T.O CONFIG, mémos T.O/LDG INHIBIT, limites N1/EGT, ILS avec CAT et pente ; style du panneau de contrôle.
- **FMGC** : HOLD, SEC F-PLN (copie/échange), missed approach, EFOB, METAR/ATIS avec presets météo, TAWS et TCAS d’entraînement, ILS avec CAT/GS.
- **Sauvegarde fichier** : snapshot JSON téléchargé/rechargé via `loadState`, validation des fichiers.
- Tests : `electricalEmergency`, `saveLoad`, inventaire alertes étendu (TAWS/TCAS, fuites, fuel temp).

## Écarts de réalisme prioritaires

### 1. Électrique / secours
- AC ESS, DC ESS, static inverter ;
- RAT et générateur d'urgence ;
- délestage des buses non essentielles ;
- batteries avec capacité/autonomie ;
- perte de générateur avec transfert et alarmes.

### 2. Hydraulique / air / antigivre
- fuites et quantités réservoirs ;
- accumulateurs et anti-skid ;
- fuites bleed, surchauffe, pré-refroidisseur ;
- antigivre moteur/voilure/sondes avec pénalité N1/carburant.

### 3. ECAM / sons
- arcs de limites N1/EGT, mémos T.O./LDG, STATUS ;
- flux dynamiques et pannes ambrées par élément ;
- boutons ECAM CLR/RCL/EMER CANC/T.O. CONFIG ;
- cloche feu, AP disconnect, chimes cabine synthétisés.

### 4. MCDU / procédures
- contraintes ALT/SPD par point, attentes, SEC F-PLN ;
- SID/STAR avec transitions et approches interrompues ;
- ILS par piste avec pente/CAT issus AIP ;
- approches VOR/DME/RNP, GPWS/TAWS, TCAS.

### 5. Modèle de vol / sol
- 6DOF simplifié, effet de sol, girouette ;
- roulette avant séparée du palonnier, frein différentiel ;
- anti-skid, piste contaminée, centrage/trim.

### 6. Cockpit
- côté F/O (PFD 2 / ND 2), ISIS, horloge ;
- EFIS VOR/ADF/TERRAIN/TCAS/radar ;
- piédestal RMP/ATC-TCAS, trim, crans volets, levier parking brake.

## Ordre d'implémentation proposé

1. Électrique secours : AC/DC ESS, RAT, générateur d'urgence, délestage.
2. Hydraulique : fuites, quantités, accumulateur, anti-skid.
3. Air : fuites bleed, surchauffe, antigivre.
4. ECAM/sons : limites, procédures, alarmes.
5. MCDU/procédures avancées.
6. Modèle de vol/sol.
7. Cockpit F/O et périphériques.

## Premier jalon réalisé

- RAT déployable manuellement et automatiquement en vol ;
- générateur d’urgence alimentant AC ESS / DC ESS ;
- affichage ECAM ELEC et STATUS ;
- tests de déploiement, perte AC, alimentation secours et retour au sol ;
- dépendances mises à jour (React 19.3, Vite 8.4, Vitest 5.1, TypeScript 7.0).

## Reste à faire

- **MCDU** : pages HOLD, SEC F-PLN, TAKEOFF (V1/VR/V2+FLEX calculés), METAR/ATIS ; édition des contraintes ALT/SPD par point ; transitions SID/STAR sélectionnables ; approches VOR/DME de base.
- **Sons ECAM** : cloche feu continue, cavalry AP disconnect, chimes cabine, triple-click (synthèse WebAudio, sans asset).
- **Sol/vol** : roulette avant séparée du palonnier, frein différentiel, piste contaminée, anti-skid.
- **Cockpit** : côté F/O (PFD 2 / ND 2), ISIS, EFIS VOR/ADF/TERRAIN.
- **Training** : station instructeur (V1 cut, windshear, unreliable speed), débriefing/export vol CSV/KML, replay.
- **Save/load** : raccourci clavier, slots multiples.
