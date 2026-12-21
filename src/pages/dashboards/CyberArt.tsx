/*
 * CyberArt — looping AI / security illustrations for the Phause dashboard.
 * Pure SVG + CSS animation (see PhauseDashboard.css). No images, no JS timers,
 * no network: lightweight, crisp at any size, and paused for reduced-motion.
 */
import type { CSSProperties } from 'react';

const tone = (c: string, c2?: string): CSSProperties =>
  ({ ['--c' as string]: c, ['--c2' as string]: c2 ?? c }) as CSSProperties;

const rad = (deg: number) => (deg * Math.PI) / 180;

/* Neural network — nodes pulse, links carry flowing data */
export function NeuralNet({ color }: { color: string }) {
  const N: Array<[number, number]> = [[20, 86], [52, 40], [84, 78], [116, 30], [148, 64], [180, 24], [176, 98], [110, 100], [60, 108]];
  const L: Array<[number, number]> = [[0, 1], [1, 2], [1, 3], [2, 3], [3, 4], [4, 5], [4, 6], [2, 7], [7, 4], [0, 8], [8, 2], [7, 6]];
  return (
    <svg viewBox="0 0 200 120" className="cy-art" style={tone(color)} preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      {L.map(([a, b], i) => (
        <line key={i} className="cy-flow" x1={N[a][0]} y1={N[a][1]} x2={N[b][0]} y2={N[b][1]} style={{ animationDelay: `${i * -0.45}s` }} />
      ))}
      {N.map(([x, y], i) => (
        <g key={i}>
          <circle className="cy-node" cx={x} cy={y} r={i % 3 === 0 ? 4.5 : 3} style={{ animationDelay: `${i * -0.5}s` }} />
          <circle className="cy-ring" cx={x} cy={y} r={i % 3 === 0 ? 8 : 6} />
        </g>
      ))}
    </svg>
  );
}

/* Radar + shield — sweeping scan, blips pinging */
export function RadarShield({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 120 120" className="cy-art" style={tone(color)} preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      <circle className="cy-ln" cx="60" cy="60" r="18" />
      <circle className="cy-ln" cx="60" cy="60" r="34" />
      <circle className="cy-ln" cx="60" cy="60" r="50" />
      <line className="cy-ln" x1="10" y1="60" x2="110" y2="60" />
      <line className="cy-ln" x1="60" y1="10" x2="60" y2="110" />
      <g className="cy-spin cy-spin--4">
        <circle cx="60" cy="60" r="50" fill="none" />
        <path d="M60 60 L60 10 A50 50 0 0 1 95.4 24.6 Z" className="cy-wedge" />
        <line x1="60" y1="60" x2="60" y2="10" className="cy-beam" />
      </g>
      <path className="cy-shield" d="M60 42 L76 48 V62 C76 72 69 78 60 82 C51 78 44 72 44 62 V48 Z" />
      <path className="cy-ln-strong" d="M53 61 L58 66 L68 55" />
      {[[92, 40, 0], [30, 84, -1.1], [84, 92, -2.2]].map(([x, y, d], i) => (
        <circle key={i} className="cy-ping" cx={x} cy={y} r="6" style={{ animationDelay: `${d}s` }} />
      ))}
      {[[92, 40], [30, 84], [84, 92]].map(([x, y], i) => (
        <circle key={i} className="cy-dot" cx={x} cy={y} r="2.2" />
      ))}
    </svg>
  );
}

/* Phishing hook over an envelope — hook bobs, alert pings */
export function PhishHook({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 160 130" className="cy-art" style={tone(color, 'var(--cy-red)')} preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      <circle className="cy-ping" cx="80" cy="88" r="26" />
      <circle className="cy-ping" cx="80" cy="88" r="26" style={{ animationDelay: '-1.4s' }} />
      <rect className="cy-ln-strong" x="30" y="62" width="100" height="62" rx="7" />
      <path className="cy-ln-strong" d="M30 68 L80 102 L130 68" />
      <g className="cy-bob">
        <path className="cy-hook" d="M80 -6 V46 A9 9 0 1 1 71 55" />
        <circle className="cy-dot" cx="80" cy="-2" r="2.5" />
      </g>
      <g className="cy-blink">
        <path className="cy-alert" d="M128 20 L142 44 H114 Z" />
        <line className="cy-alert-mark" x1="128" y1="28" x2="128" y2="36" />
        <circle className="cy-alert-dot" cx="128" cy="40" r="1.3" />
      </g>
    </svg>
  );
}

/* Wireframe globe — meridians rotate, a satellite orbits */
export function Globe({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 120 120" className="cy-art" style={tone(color)} preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      <circle className="cy-ln-strong" cx="60" cy="60" r="40" />
      {[0, -1.6, -3.2].map((d, i) => (
        <ellipse key={i} className="cy-mer" cx="60" cy="60" rx="40" ry="40" style={{ animationDelay: `${d}s` }} />
      ))}
      <path className="cy-ln" d="M24 44 Q60 53 96 44" />
      <line className="cy-ln" x1="20" y1="60" x2="100" y2="60" />
      <path className="cy-ln" d="M24 76 Q60 67 96 76" />
      <g transform="translate(60 60) rotate(-24) scale(1 0.28)">
        <circle className="cy-ln" r="54" strokeDasharray="3 5" />
        <g className="cy-spin cy-spin--7">
          <circle r="54" fill="none" />
          <circle className="cy-dot" cx="54" cy="0" r="5" />
        </g>
      </g>
    </svg>
  );
}

/* Hero AI core — layered rotating rings around a pulsing core */
export function AICore({ color, color2 }: { color: string; color2: string }) {
  const nodes = Array.from({ length: 6 }, (_, i) => {
    const a = rad(i * 60 - 90);
    return [120 + 84 * Math.cos(a), 100 + 84 * Math.sin(a)] as const;
  });
  const hex = Array.from({ length: 6 }, (_, i) => {
    const a = rad(i * 60 - 30);
    return `${(120 + 30 * Math.cos(a)).toFixed(1)},${(100 + 30 * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg viewBox="0 0 240 200" className="cy-art" style={tone(color, color2)} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <circle className="cy-glow" cx="120" cy="100" r="60" />
      <g className="cy-spin cy-spin--40">
        <circle className="cy-ln" cx="120" cy="100" r="92" strokeDasharray="2 9" />
      </g>
      <g className="cy-spin cy-spin--18 cy-rev">
        <circle className="cy-ln-strong" cx="120" cy="100" r="64" strokeDasharray="22 12" />
      </g>
      <g className="cy-spin cy-spin--24">
        <circle cx="120" cy="100" r="84" fill="none" className="cy-ln" />
        {nodes.map(([x, y], i) => (
          <g key={i}>
            <line className="cy-flow" x1="120" y1="100" x2={x} y2={y} style={{ animationDelay: `${i * -0.5}s` }} />
            <circle className={i % 2 ? 'cy-dot2' : 'cy-dot'} cx={x} cy={y} r="4" />
          </g>
        ))}
      </g>
      <polygon className="cy-hex" points={hex} />
      <circle className="cy-core" cx="120" cy="100" r="13" />
      <text x="120" y="104.5" textAnchor="middle" className="cy-core-text">AI</text>
    </svg>
  );
}

/* Flowing signal wave — used as an analysis strip */
export function Wave({ color, color2 }: { color: string; color2: string }) {
  const path = (amp: number, phase: number) =>
    Array.from({ length: 121 }, (_, i) => {
      const x = i * 10;
      const y = 20 + amp * Math.sin((2 * Math.PI * x) / 150 + phase);
      return `${i ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
    }).join(' ');
  return (
    <svg viewBox="0 0 600 40" className="cy-wave-svg" style={tone(color, color2)} preserveAspectRatio="none" aria-hidden="true">
      <g className="cy-wave">
        <path className="cy-wave-a" d={path(11, 0)} vectorEffect="non-scaling-stroke" />
        <path className="cy-wave-b" d={path(7, 1.7)} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

/* Circuit traces — data pulses travel along the board */
export function CircuitBg({ color }: { color: string }) {
  const P = [
    'M0 28 H40 L52 40 H110 L122 28 H200',
    'M0 64 H64 L76 52 H132 L144 64 H200',
    'M0 100 H30 L42 88 H96 L108 100 H200',
    'M150 0 V22 L162 34 V120',
  ];
  return (
    <svg viewBox="0 0 200 120" className="cy-art" style={tone(color)} preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      {P.map((d, i) => (
        <g key={i}>
          <path className="cy-ln" d={d} />
          <path className="cy-flow cy-flow--fast" d={d} style={{ animationDelay: `${i * -0.7}s` }} />
        </g>
      ))}
      {[[40, 28], [110, 40], [64, 64], [132, 52], [96, 88], [162, 34]].map(([x, y], i) => (
        <circle key={i} className="cy-node" cx={x} cy={y} r="2.6" style={{ animationDelay: `${i * -0.6}s` }} />
      ))}
    </svg>
  );
}
