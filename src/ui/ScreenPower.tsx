import type { ReactNode } from 'react';

export function ScreenPower({
  on,
  children,
  label = 'AC BUS OFF',
}: {
  on: boolean;
  children: ReactNode;
  label?: string;
}) {
  return (
    <div className="screen-power">
      {children}
      {!on && (
        <div className="screen-power-off">
          <span>{label}</span>
          <small>OVERHEAD (O)</small>
        </div>
      )}
    </div>
  );
}
