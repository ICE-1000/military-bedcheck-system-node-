"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV = [
  { href: "/admin", label: "DASHBOARD", icon: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z" },
  { href: "/admin/trainees", label: "TRAINEES", icon: "M17 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  { href: "/admin/schedule", label: "SCHEDULE", icon: "M12 8v4l3 3M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" },
  { href: "/admin/flags", label: "STATUS FLAGS", icon: "M4 21V4M4 4h13l-2 4 2 4H4" },
  { href: "/admin/sitrep", label: "SITREP", icon: "M9 12h6M9 16h6M9 8h6M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" },
  { href: "/admin/network", label: "NETWORK ACCESS", icon: "M5 12.55a11 11 0 0 1 14.08 0M8.5 16.4a6 6 0 0 1 7 0M12 20h.01M2 8.82a16 16 0 0 1 20 0" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [checked, setChecked] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    api("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (!data.authenticated) {
          router.replace("/login");
        } else {
          setUsername(data.username);
          setChecked(true);
        }
      });
  }, [router]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  if (!checked) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-xs tracking-wider"
        style={{ background: "var(--tts-bg)", color: "var(--tts-text-faint)" }}
      >
        VERIFYING SESSION…
      </div>
    );
  }

  return (
    <div className="min-h-screen flex" style={{ background: "var(--tts-bg)", color: "var(--tts-text)" }}>
      <aside
        className="w-52 shrink-0 border-r flex flex-col justify-between py-4"
        style={{ borderColor: "var(--tts-border)", background: "var(--tts-bg-alt)" }}
      >
        <div>
          <div
            className="px-4 pb-3 mb-2 border-b"
            style={{ borderColor: "var(--tts-panel-raised)" }}
          >
            <p className="text-[10px] tracking-[2.5px]" style={{ color: "var(--tts-copper)" }}>
              TTS
            </p>
            <p className="text-[10px] mt-0.5" style={{ color: "var(--tts-text-faint)" }}>
              DUTY OFFICER CONSOLE
            </p>
          </div>
          <nav className="px-2">
            {NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2 px-2.5 py-2 text-[11px] tracking-wide border-l-2"
                  style={{
                    borderColor: active ? "var(--tts-copper)" : "transparent",
                    background: active ? "var(--tts-panel)" : "transparent",
                    color: active ? "var(--tts-text)" : "var(--tts-text-dim)",
                  }}
                >
                  <NavIcon path={item.icon} color={active ? "var(--tts-copper)" : "var(--tts-text-faint)"} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="px-4 pt-3 border-t" style={{ borderColor: "var(--tts-panel-raised)" }}>
          <p className="text-[9px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
            OPERATOR
          </p>
          <p className="text-[11px] mt-0.5">{username?.toUpperCase()}</p>
          <button
            onClick={logout}
            className="text-[9.5px] tracking-wide underline mt-0.5"
            style={{ color: "var(--tts-text-faint)" }}
          >
            DUTY OFFICER · SIGN OUT
          </button>
          <Link
            href="/kiosk"
            className="block mt-3 text-[9.5px] tracking-wide underline"
            style={{ color: "var(--tts-copper)" }}
          >
            OPEN KIOSK TERMINAL →
          </Link>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <div
          className="flex items-center justify-between px-6 py-2.5 border-b text-[10px] tracking-wide"
          style={{ borderColor: "var(--tts-border)", color: "var(--tts-text-faint)" }}
        >
          <span>ZDF TRAINING WING · CAMP GAMMA</span>
          <div className="flex items-center gap-4">
            <span style={{ color: "var(--tts-status-present)" }} className="font-mono text-xs">
              {now.toLocaleTimeString("en-GB", { hour12: false })}Z
            </span>
            <ThemeToggle />
          </div>
        </div>
        <main className="flex-1 p-8 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

function NavIcon({ path, color }: { path: string; color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ color }}>
      <path d={path} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
