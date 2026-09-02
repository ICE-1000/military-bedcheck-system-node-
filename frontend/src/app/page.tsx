import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Home() {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-6 text-center font-mono relative"
      style={{ background: "var(--tts-bg)", color: "var(--tts-text)" }}
    >
      <div className="absolute top-6 right-6">
        <ThemeToggle />
      </div>
      <div className="flex items-center gap-2 mb-1">
        <ShieldStarIcon />
        <span className="text-[11px] tracking-[3px]" style={{ color: "var(--tts-copper)" }}>
          TTS &mdash; TRAINEE TRACKING SYSTEM
        </span>
      </div>
      <p className="text-[10px] tracking-[1.5px] mb-8" style={{ color: "var(--tts-text-faint)" }}>
        ZDF TRAINING WING &middot; CAMP GAMMA
      </p>
      <h1 className="text-xl tracking-wide mb-10" style={{ color: "var(--tts-text)" }}>
        BED CHECK &amp; ATTENDANCE MANAGEMENT
      </h1>

      <div className="flex flex-col sm:flex-row gap-3">
        <Link
          href="/kiosk"
          className="border px-8 py-5 transition-colors text-left"
          style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
        >
          <p className="text-[12px] tracking-wide" style={{ color: "var(--tts-text)" }}>
            TRAINEE KIOSK
          </p>
          <p className="text-[10px] mt-1 tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
            SCAN IN FOR BED CHECK
          </p>
        </Link>
        <Link
          href="/login"
          className="border px-8 py-5 transition-colors text-left"
          style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
        >
          <p className="text-[12px] tracking-wide" style={{ color: "var(--tts-text)" }}>
            DUTY OFFICER CONSOLE
          </p>
          <p className="text-[10px] mt-1 tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
            REGISTER TRAINEES &middot; MANAGE FLAGS &middot; SITREP
          </p>
        </Link>
      </div>

      <p className="text-[9px] tracking-wide mt-12" style={{ color: "var(--tts-text-faint)", opacity: 0.6 }}>
        SECURE &middot; INTERNAL USE ONLY &middot; TTS v1.0
      </p>
    </div>
  );
}

function ShieldStarIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" style={{ color: "var(--tts-copper)" }}>
      <path
        d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3ZM12 8l1.1 2.3 2.5.3-1.8 1.7.5 2.5L12 13.5l-2.3 1.3.5-2.5-1.8-1.7 2.5-.3L12 8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}
