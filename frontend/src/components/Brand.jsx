export default function Brand({ href = "./", label = "Pinpoint home" }) {
  return (
    <a className="brand" href={href} aria-label={label}>
      <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect className="brand-tile" width="32" height="32" rx="9" />
        <circle className="brand-ring" cx="16" cy="16" r="6.3" />
        <circle className="brand-core" cx="16" cy="16" r="2.4" />
        <path className="brand-ticks" d="M16 2.4v3.2M16 26.4v3.2M2.4 16h3.2M26.4 16h3.2" />
      </svg>
      Pinpoint
    </a>
  );
}
