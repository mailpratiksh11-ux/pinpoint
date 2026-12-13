export default function Brand({ href = "./", label = "Pinpoint home" }) {
  return (
    <a className="brand" href={href} aria-label={label}>
      <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect className="brand-tile" width="32" height="32" rx="8" />
        <path
          className="brand-pin"
          d="M16 7.2c-4.2 0-7.5 3.2-7.5 7.3 0 5.1 7.5 11.8 7.5 11.8s7.5-6.7 7.5-11.8c0-4.1-3.3-7.3-7.5-7.3Z"
        />
        <circle className="brand-dot" cx="16" cy="14.4" r="2.6" />
      </svg>
      Pinpoint
    </a>
  );
}
