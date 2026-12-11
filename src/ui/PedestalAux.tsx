import type { SimState } from '../core/bus';
import { formatFreqMhz } from '../navdata/database';

/** Panneaux radio du piédestal, sous le MCDU. */
export function PedestalAux({ state }: { state: SimState }) {
  const units = [
    {
      title: 'RMP 1',
      sub: 'VHF 1',
      freq: formatFreqMhz(state.radio.nav1Freq),
      ident: state.radio.nav1Ident ?? '-----',
    },
    {
      title: 'RMP 2',
      sub: 'VHF 2',
      freq: formatFreqMhz(state.radio.nav2Freq),
      ident: state.radio.nav2Ident ?? '-----',
    },
  ];

  return (
    <div className="pedestal-aux">
      {units.map((u) => (
        <div className="aux-unit" key={u.title}>
          <div className="aux-head">
            <span>{u.title}</span>
            <small>{u.sub}</small>
          </div>
          <div className="aux-display">{u.freq}</div>
          <div className="aux-sub">ACTIVE · {u.ident}</div>
        </div>
      ))}
    </div>
  );
}
