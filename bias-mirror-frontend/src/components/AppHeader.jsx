import { Link } from "react-router-dom";

export default function AppHeader() {
  return (
    <header className="header">
      <Link to="/" className="header-brand">
        <svg
          width="28"
          height="28"
          viewBox="0 0 28 28"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="header-logo-svg"
          aria-hidden="true"
        >
          <rect
            x="1.25"
            y="1.25"
            width="25.5"
            height="25.5"
            rx="7"
            fill="#101014"
            stroke="#ff8a5c"
            strokeWidth="1.2"
          />
          <path
            d="M14 6V22"
            stroke="#ff8a5c"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeDasharray="2 2.5"
          />
          <path
            d="M10.8 9.2L6.4 14L10.8 18.8"
            stroke="#f5f4f8"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M17.2 9.2L21.6 14L17.2 18.8"
            stroke="#a6a3b8"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>Bias Mirror</span>
      </Link>

      <span className="header-meta">v3 · DeBERTa</span>
    </header>
  );
}