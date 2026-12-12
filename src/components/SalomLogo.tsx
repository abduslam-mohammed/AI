interface SalomLogoProps {
  size?: number;
  className?: string;
}

export function SalomLogo({ size = 28, className = '' }: SalomLogoProps) {
  return (
    <svg
      width={size}
      height={size}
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
        rx="8"
        className="stroke-slate-300 dark:stroke-slate-700 fill-white dark:fill-[#161A22]"
        strokeWidth="1.5"
      />
      <path
        d="M23.5 11.5L18 8.5L11.5 12.25V16.25L24.5 19.75V23.75L18 27.5L12.5 24.5"
        className="stroke-blue-600 dark:stroke-blue-400"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="18"
        cy="18"
        r="2"
        className="fill-slate-900 dark:fill-slate-100"
      />
    </svg>
  );
}
