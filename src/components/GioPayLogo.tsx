export function GioPayLogo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="10"
        className="fill-[var(--ink-primary)]"
      />
      <path
        d="M18 8.5L25.5 11.7V17.4C25.5 22.1 22.3 25.8 18 27.5C13.7 25.8 10.5 22.1 10.5 17.4V11.7L18 8.5Z"
        stroke="var(--bg-canvas)"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 18H21.5M18 14.5V21.5"
        stroke="var(--bg-canvas)"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.92"
      />
    </svg>
  );
}
