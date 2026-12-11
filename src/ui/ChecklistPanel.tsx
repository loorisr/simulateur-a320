import { useEffect, useMemo, useState } from 'react';
import type { SimState } from '../core/bus';
import { CHECKLIST_GROUPS, checklistItemDone } from './checklist';

export function ChecklistPanel({
  state,
  onClose,
  inline = false,
}: {
  state: SimState;
  onClose: () => void;
  inline?: boolean;
}) {
  const [manual, setManual] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('a320.checklist') ?? '{}') as Record<string, boolean>;
    } catch {
      return {};
    }
  });

  useEffect(() => {
    localStorage.setItem('a320.checklist', JSON.stringify(manual));
  }, [manual]);

  const progress = useMemo(() => {
    let done = 0;
    let total = 0;
    for (const group of CHECKLIST_GROUPS) {
      for (const item of group.items) {
        total += 1;
        if (checklistItemDone(item, state, manual)) done += 1;
      }
    }
    return { done, total };
  }, [state, manual]);

  const reset = () => setManual({});

  return (
    <aside className={`checklist-drawer ${inline ? 'inline' : ''}`}>
      <header className="checklist-head">
        <div>
          <h2>CHECK-LIST</h2>
          <p>Vol complet LFBO → LFPG — les lignes automatiques suivent la simulation.</p>
        </div>
        <div className="checklist-progress">
          <b>{progress.done}</b> / {progress.total}
        </div>
        <button type="button" onClick={onClose}>FERMER (K)</button>
      </header>

      <div className="checklist-scroll">
        {CHECKLIST_GROUPS.map((group) => {
          const doneCount = group.items.filter((i) => checklistItemDone(i, state, manual)).length;
          return (
            <section className="checklist-group" key={group.title}>
              <h3>
                {group.title}
                <span>{doneCount}/{group.items.length}</span>
              </h3>
              {group.items.map((item) => {
                const done = checklistItemDone(item, state, manual);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`checklist-item ${done ? 'is-done' : ''} ${item.manual ? 'is-manual' : 'is-auto'}`}
                    onClick={() => {
                      if (item.manual) {
                        setManual((m) => ({ ...m, [item.id]: !m[item.id] }));
                      }
                    }}
                    disabled={!item.manual}
                  >
                    <span className="check-box">{done ? '✓' : ''}</span>
                    <span>{item.label}</span>
                    <small>{item.manual ? 'MANUEL' : 'AUTO'}</small>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>

      <footer className="checklist-foot">
        <span>Raccourci K · O pour l’overhead · V pour la carte</span>
        <button type="button" onClick={reset}>RÉINITIALISER</button>
      </footer>
    </aside>
  );
}
