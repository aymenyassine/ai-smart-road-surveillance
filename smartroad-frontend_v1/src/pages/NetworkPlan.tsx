export function NetworkPlan() {
  return (
    <svg className="network-plan" viewBox="0 0 800 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="street-blocks" width="92" height="66" patternUnits="userSpaceOnUse" patternTransform="rotate(-17)">
          <rect width="92" height="66" fill="#294538" />
          <path d="M0 0H92V66H0Z" fill="none" stroke="#3e5b49" strokeWidth="5" />
          <g fill="#304d3d" stroke="#385542" strokeWidth="1">
            <path d="M8 8h31v18H8zM45 8h38v18H45zM8 34h21v24H8zM35 34h48v24H35z" />
          </g>
        </pattern>
        <pattern id="street-blocks-south" width="74" height="54" patternUnits="userSpaceOnUse" patternTransform="rotate(21)">
          <rect width="74" height="54" fill="#294538" />
          <path d="M0 0H74V54H0Z" fill="none" stroke="#3e5b49" strokeWidth="5" />
          <g fill="#304d3d" stroke="#385542" strokeWidth="1">
            <path d="M7 7h26v17H7zM40 7h27v17H40zM7 31h60v16H7z" />
          </g>
        </pattern>
        <clipPath id="plan-south">
          <path d="M-20 300C95 275 158 230 252 215S395 183 477 131 625 70 820 102V430H-20Z" />
        </clipPath>
      </defs>
      <rect width="800" height="410" fill="url(#street-blocks)" />
      <g clipPath="url(#plan-south)">
        <rect width="800" height="410" fill="url(#street-blocks-south)" />
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-20 300C95 275 158 230 252 215S395 183 477 131 625 70 820 102"
          stroke="#19372e" strokeWidth="20" />
        <path d="M-20 300C95 275 158 230 252 215S395 183 477 131 625 70 820 102"
          stroke="#839e87" strokeWidth="2.5" />
        <path d="M158-20C191 53 209 116 252 215S360 319 409 430"
          stroke="#19372e" strokeWidth="15" />
        <path d="M158-20C191 53 209 116 252 215S360 319 409 430"
          stroke="#688770" strokeWidth="2" />
      </g>
      <circle cx="252" cy="215" r="8" fill="#19372e" stroke="#b8d1b1" strokeWidth="2" />
      <circle cx="252" cy="215" r="3" fill="#b8d1b1" />
    </svg>
  );
}
