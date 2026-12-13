import Link from 'next/link';

export default function Brand() {
  return (
    <Link href="/" className="hub-brand" aria-label="EngCalc Hub home">
      <span className="hub-mark" aria-hidden="true">
        <svg width="27" height="27" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
          <path d="M5 26 26 5v21H5Z M15 22l7-7v7h-7Z" />
          <path d="m10.5 20.5 2 2m2-6 2 2m2-6 2 2" />
        </svg>
      </span>
      <span>EngCalc<span className="brand-hub"> Hub</span></span>
    </Link>
  );
}
