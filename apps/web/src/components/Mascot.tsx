/** The mascot artwork in its own coordinate space (viewBox "0 -6 160 160"). Colours mirror the mobile theme. */
const ink = '#2A0F5C';
const m = { cheek: '#F59BC4', mouth: '#E5508F', tongue: '#FF9CC6', bow: '#7A3FF0', eyeWhite: '#F1ECFF', capBand: '#5A2FCF', capBoard: '#6A3BE0', capShine: '#9C7BFF', tassel: '#C98A00', purple: '#8B45F5', gold: '#F5B81C' };

export function MascotShapes() {
  return (
    <>
      <ellipse cx={34} cy={126} rx={12} ry={6} fill={m.cheek} opacity={0.75} />
      <ellipse cx={126} cy={126} rx={12} ry={6} fill={m.cheek} opacity={0.75} />
      <path d="M60 118 Q80 146 100 118 Q80 124 60 118 Z" fill={m.mouth} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      <path d="M70 131 Q80 137 90 131" fill="none" stroke={m.tongue} strokeWidth={3} strokeLinecap="round" />
      <rect x={74} y={80} width={12} height={8} rx={3} fill={m.bow} stroke={ink} strokeWidth={3} />
      <circle cx={48} cy={86} r={31} fill={m.purple} stroke={ink} strokeWidth={4} />
      <circle cx={112} cy={86} r={31} fill={m.purple} stroke={ink} strokeWidth={4} />
      <circle cx={48} cy={86} r={21} fill={m.eyeWhite} stroke={ink} strokeWidth={3} />
      <circle cx={112} cy={86} r={21} fill={m.eyeWhite} stroke={ink} strokeWidth={3} />
      <circle cx={53} cy={90} r={11.5} fill={ink} />
      <circle cx={107} cy={90} r={11.5} fill={ink} />
      <circle cx={57} cy={85} r={4.2} fill="#FFFFFF" />
      <circle cx={111} cy={85} r={4.2} fill="#FFFFFF" />
      <circle cx={49} cy={95} r={1.8} fill="#FFFFFF" />
      <circle cx={103} cy={95} r={1.8} fill="#FFFFFF" />
      <path d="M56 50 Q84 66 120 46 L118 60 Q86 76 60 62 Z" fill={m.capBand} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      <polygon points="34,40 98,10 150,24 88,58" fill={m.capBoard} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      <path d="M60 34 L98 17" fill="none" stroke={m.capShine} strokeWidth={3} strokeLinecap="round" />
      <path d="M94 32 Q56 26 40 50 L38 64" fill="none" stroke={m.gold} strokeWidth={4.5} strokeLinecap="round" />
      <circle cx={94} cy={32} r={5.5} fill={m.gold} stroke={ink} strokeWidth={2.5} />
      <path d="M31 62 L45 62 L48 84 L28 84 Z" fill={m.gold} stroke={ink} strokeWidth={3} strokeLinejoin="round" />
      <path d="M35 68 L34 82 M41 68 L42 82" fill="none" stroke={m.tassel} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

/** The Stoodley mascot: one fixed illustration. Decorative (hidden from screen readers) unless `label` is set. */
export function Mascot({ size = 96, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 -6 160 160" className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <MascotShapes />
    </svg>
  );
}
