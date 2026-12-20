export function Flight() {
  return (
    <svg
      aria-hidden="true"
      className="flight"
      viewBox="0 0 720 530"
      fill="none"
    >
      <defs>
        <linearGradient id="wake" x1="0%" x2="94%" y1="100%" y2="15%">
          <stop stopColor="#1e73ed" stopOpacity="0" />
          <stop offset=".42" stopColor="#0caedf" />
          <stop offset=".8" stopColor="#44fcd1" />
          <stop offset="1" stopColor="#d9fff6" />
        </linearGradient>
        <linearGradient id="wing" x1="0" x2="1" y1="1" y2=".25">
          <stop stopColor="#4de3bf" />
          <stop offset=".55" stopColor="#a2ffe0" />
          <stop offset="1" stopColor="#f1fff9" />
        </linearGradient>
        <linearGradient id="edge" x1=".15" x2=".8" y1="1" y2="0">
          <stop stopColor="#088a9e" />
          <stop offset=".38" stopColor="#20dab5" />
          <stop offset=".82" stopColor="#8dffdd" />
          <stop offset="1" stopColor="#d8ffef" />
        </linearGradient>
        <linearGradient id="fold" x1=".2" x2=".9" y1=".9" y2=".1">
          <stop stopColor="#016277" />
          <stop offset=".5" stopColor="#00a998" />
          <stop offset="1" stopColor="#74ffdf" />
        </linearGradient>
        <radialGradient id="aura">
          <stop stopColor="#16e2b5" stopOpacity=".22" />
          <stop offset="1" stopColor="#16bba1" stopOpacity="0" />
        </radialGradient>
        <pattern
          id="points"
          width="26"
          height="26"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="1" fill="currentColor" opacity=".2" />
        </pattern>
      </defs>
      <ellipse cx="409" cy="243" rx="310" ry="245" fill="url(#aura)" />
      <ellipse
        cx="400"
        cy="255"
        rx="300"
        ry="242"
        fill="url(#points)"
        opacity=".55"
      />
      <g
        stroke="currentColor"
        opacity=".19"
        strokeWidth=".8"
        transform="rotate(-24 414 246)"
      >
        <ellipse cx="414" cy="246" rx="260" ry="148" strokeDasharray="3 8" />
        <ellipse cx="414" cy="246" rx="344" ry="186" />
        <path d="M76 246H800M414 50V442" strokeDasharray="2 6" />
      </g>
      <g stroke="url(#wake)">
        {Array.from({ length: 39 }, (_, i) => (
          <path
            key={i}
            d={`M${-160 + i * 6} ${439 + i * 3} C ${95 + i * 4} ${594 - i * 6} ${251 - i * 1.6} ${411 + i * 1.1} 434 238`}
            strokeWidth={i % 7 === 0 ? 1.6 : 0.7}
            opacity={i % 7 === 0 ? 0.7 : 0.26}
          />
        ))}
        <path
          d="M-90 480 Q240 558 434 238"
          strokeWidth="2"
          strokeDasharray="4 10"
          className="trail"
        />
      </g>
      {Array.from({ length: 73 }, (_, i) => (
        <circle
          key={i}
          cx={96 + ((i * 153.11) % 609)}
          cy={35 + ((i * 97.7) % 451)}
          r={i % 7 === 0 ? 1.8 : 0.9}
          fill="currentColor"
          opacity={0.16 + (i % 6) * 0.12}
        />
      ))}
      {[
        [190, 228],
        [322, 101],
        [616, 298],
        [515, 408],
        [243, 372],
        [648, 143],
      ].map(([x, y], i) => (
        <path
          key={x}
          transform={`translate(${x} ${y}) scale(${i % 2 ? 0.65 : 1})`}
          d="M0 -9Q.8 -.8 9 0Q.8 .8 0 9Q-.8 .8 -9 0Q-.8 -.8 0 -9"
          fill="currentColor"
        />
      ))}
      <g className="plane" strokeLinejoin="round">
        <path d="M238 205 583 87 365 250Z" fill="url(#wing)" stroke="#cbffef" />
        <path d="M365 250 583 87 391 323Z" fill="url(#fold)" />
        <path d="M391 323 413 264 583 87Z" fill="#03636a" />
        <path d="M391 323 413 264 450 287Z" fill="#17b5a0" />
        <path d="M413 264 583 87 509 352Z" fill="url(#edge)" stroke="#93ffde" />
        <path
          d="M238 205 583 87 509 352M413 264 583 87"
          stroke="white"
          opacity=".82"
          strokeWidth="1.4"
        />
      </g>
    </svg>
  );
}
