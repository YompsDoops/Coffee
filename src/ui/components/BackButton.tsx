import { useLocation, useNavigate } from 'react-router-dom';

/** Round back button over a hero (bean page, guide entry). Goes back, or to `fallback` when opened directly. */
export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <button
      type="button" className="back" aria-label="Back"
      onClick={() => (location.key === 'default' ? navigate(fallback, { replace: true }) : navigate(-1))}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
  );
}
