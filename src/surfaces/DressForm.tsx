import { useId } from 'react';

export type Measurements = { heightCm: number; shoulderCm: number; waistCm: number; hipCm: number };

// Illustrative dress form. Project the four measurements onto a symmetric
// torso and keep the stand fixed while height, girth and shoulders change.
function shape(b: Measurements) {
  const h = b.heightCm * 2.03,
    s = b.shoulderCm * 3.25;
  const w = b.waistCm * 1.15,
    p = b.hipCm * 1.19;
  const bust = Math.max(s * 0.72, w * 0.77 + p * 0.27);
  const base = 505,
    top = base - h;
  const sy = top + h * 0.16,
    wy = top + h * 0.54,
    py = top + h * 0.84;
  const path = [
    'M',
    -31,
    top,
    'H',
    31,
    'Q',
    30,
    sy - 21,
    42,
    sy - 19,
    'L',
    s,
    sy,
    'Q',
    s - 6,
    sy + 41,
    bust,
    top + h * 0.34,
    'C',
    bust - 3,
    wy - 32,
    w,
    wy - 22,
    w,
    wy,
    'C',
    w,
    wy + 28,
    p,
    py - 46,
    p,
    py,
    'L',
    p - 8,
    base,
    'Q',
    0,
    base + 13,
    8 - p,
    base,
    'L',
    -p,
    py,
    'C',
    -p,
    py - 46,
    -w,
    wy + 28,
    -w,
    wy,
    'C',
    -w,
    wy - 22,
    3 - bust,
    wy - 32,
    -bust,
    top + h * 0.34,
    'Q',
    6 - s,
    sy + 41,
    -s,
    sy,
    'L',
    -42,
    sy - 19,
    'Q',
    -30,
    sy - 21,
    -31,
    top,
    'Z',
  ].join(' ');
  return { h, s, w, p, bust, top, sy, wy, py, path };
}

export function DressForm({
  value,
  previous,
  focus = 'waistCm',
}: {
  value: Measurements;
  previous?: Measurements;
  focus?: keyof Measurements;
}) {
  const id = useId().replaceAll(':', '');
  const { h, s, w, p, bust, top, sy, wy, py, path } = shape(value);
  const old = previous && shape(previous);
  // Keep both silhouettes in the frame, including the previous version's guides.
  const half = Math.ceil(Math.max(153, s, p, bust, old?.s ?? 0, old?.p ?? 0, old?.bust ?? 0)) + 12;
  const start = Math.min(126, top - 38, (old?.top ?? top) - 38);
  const cloth = id + '-cloth',
    metal = id + '-metal',
    grain = id + '-grain';
  const fill = (name: string) => 'url(#' + name + ')';
  function guide(y: number, radius: number, key: keyof Measurements) {
    const active = focus === key;
    const stroke = active ? '#1864ec' : '#7c9fd2';
    return (
      <g>
        <path
          d={['M', -radius, y, 'Q', 0, y + 8, radius, y].join(' ')}
          fill="none"
          stroke={stroke}
          strokeWidth={active ? 5 : 2.5}
          strokeDasharray={active ? undefined : '6 5'}
        />
        {active &&
          [-radius, radius].map((x) => (
            <circle key={x} cx={x} cy={y} r={8} fill={stroke} stroke="white" strokeWidth={3} />
          ))}
      </g>
    );
  }
  return (
    <svg
      className="mw-mannequin"
      viewBox={[-half, start, 2 * half, 603 - start].join(' ')}
      role="img"
      aria-label={
        '身材比例人台，身高' +
        value.heightCm +
        '，肩宽' +
        value.shoulderCm +
        '，腰围' +
        value.waistCm +
        '，臀围' +
        value.hipCm +
        '厘米'
      }
    >
      <defs>
        <linearGradient id={cloth}>
          <stop stopColor="#9daabf" />
          <stop offset=".22" stopColor="#d8e2f2" />
          <stop offset=".54" stopColor="#fbfcff" />
          <stop offset=".77" stopColor="#d2def0" />
          <stop offset="1" stopColor="#899bb6" />
        </linearGradient>
        <linearGradient id={metal}>
          <stop stopColor="#485872" />
          <stop offset=".35" stopColor="#b1bed1" />
          <stop offset="1" stopColor="#344360" />
        </linearGradient>
        <pattern id={grain} width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 0H5 M0 0V5" stroke="#606f85" strokeWidth=".55" opacity=".48" />
        </pattern>
      </defs>
      <ellipse cy="581" rx="105" ry="8" fill="#cedcef" />
      <g fill={fill(metal)}>
        <rect x="-7" y="488" width="14" height="88" />
        <path d="M-70 580 Q-60 570 -17 569 L-8 553 H8 L17 569 Q60 570 70 580Z" />
        <rect x="-13" y={top - 25} width="26" height="27" rx="9" />
        <rect x="-34" y={top - 11} width="68" height="15" rx="5" />
      </g>
      <path data-form="current" d={path} fill={fill(cloth)} stroke="#75859e" strokeWidth="1.6" />
      <path d={path} fill={fill(grain)} />
      <g stroke="#96a6c1" strokeWidth="1.25" fill="none">
        <path d={'M0 ' + top + 'V510'} />
        {[-1, 1].map((z) => (
          <path
            key={z}
            d={[
              'M',
              z * 45,
              sy - 16,
              'Q',
              z * bust * 0.86,
              sy + 32,
              z * w * 0.52,
              wy,
              'T',
              z * p * 0.65,
              507,
              'M',
              z * s,
              sy,
              'Q',
              z * s * 0.65,
              sy + 42,
              z * bust * 0.91,
              top + h * 0.39,
            ].join(' ')}
          />
        ))}
      </g>

      {old && path !== old.path && (
        <path
          data-form="previous"
          d={old.path}
          stroke="#62738e"
          strokeDasharray="7 5"
          strokeWidth="3"
          fill="none"
        />
      )}
      {guide(sy, s, 'shoulderCm')}
      {guide(wy, w, 'waistCm')}
      {guide(py, p, 'hipCm')}
      {focus === 'heightCm' && (
        <path
          d={'M' + (6 - half) + ' ' + top + ' h14 m-7 0 V505 h-7 h14'}
          stroke="#1864ec"
          strokeWidth={4}
          fill="none"
        />
      )}
    </svg>
  );
}
