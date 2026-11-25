export default function CargoCareBrand() {
  return <span className="brand-lockup" aria-hidden="true">
    <svg className="brand-mark" viewBox="0 0 120 120" fill="none" focusable="false">
      <path className="brand-mark-line" d="M60 60 29 29M60 60l42-32M60 60 23 100M60 60l40 39" />
      <circle className="brand-mark-core" cx="60" cy="60" r="21" />
      <circle className="brand-mark-node" cx="29" cy="29" r="12" />
      <circle className="brand-mark-node" cx="102" cy="28" r="12" />
      <circle className="brand-mark-node" cx="23" cy="100" r="12" />
      <circle className="brand-mark-node" cx="100" cy="99" r="12" />
      <circle className="brand-mark-center" cx="60" cy="60" r="6" />
    </svg>
    <span><span className="brand-cargo">Cargo</span><span className="brand-care">Care</span></span>
  </span>;
}
