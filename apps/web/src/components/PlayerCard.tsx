import { useRef, useState } from "react";
import { AXES, type AxeKey } from "@actividom/shared";

export interface PlayerCardProps {
  pseudo: string;
  noteGlobale: number;
  position?: string;
  axes: Record<AxeKey, number>;
  fairPlay?: number;
  enCalibration?: boolean;
}

/**
 * Carte joueur façon FIFA. L'effet 3D (parallaxe à la souris) est en pures
 * transformations CSS — aucune dépendance 3D (décision « 3D ciblée »).
 */
export function PlayerCard({
  pseudo,
  noteGlobale,
  position,
  axes,
  fairPlay,
  enCalibration,
}: PlayerCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  function onMove(e: React.PointerEvent) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    setTilt({ x: -py * 16, y: px * 16 });
  }

  return (
    <div
      ref={ref}
      className={
        "player-card " +
        (enCalibration ? "player-card--calibration" : "player-card--calibree")
      }
      onPointerMove={onMove}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
      style={{ transform: `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
    >
      <div className="player-card__shine" />
      <div className="player-card__head">
        <div className="player-card__ovr">
          <span className="player-card__ovr-num">{noteGlobale}</span>
          {position && <span className="player-card__pos">{position}</span>}
        </div>
        {enCalibration && <span className="player-card__badge">EN CALIBRATION</span>}
      </div>
      <div className="player-card__name">{pseudo}</div>
      <div className="player-card__stats">
        {AXES.map((a) => (
          <div className="player-card__stat" key={a.key}>
            <span className="player-card__stat-val">{axes[a.key]}</span>
            <span className="player-card__stat-label">{a.label}</span>
          </div>
        ))}
        {fairPlay !== undefined && (
          <div className="player-card__stat player-card__stat--fair">
            <span className="player-card__stat-val">{fairPlay}</span>
            <span className="player-card__stat-label">Fair-play</span>
          </div>
        )}
      </div>
    </div>
  );
}
