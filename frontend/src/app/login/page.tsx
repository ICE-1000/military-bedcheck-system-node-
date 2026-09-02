"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Login failed");
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-6 font-mono relative"
      style={{ background: "var(--tts-bg)", color: "var(--tts-text)" }}
    >
      <div className="absolute top-6 right-6">
        <ThemeToggle />
      </div>
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm border p-8"
        style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
      >
        <p className="text-[10px] tracking-[2.5px]" style={{ color: "var(--tts-copper)" }}>
          TTS &middot; DUTY OFFICER
        </p>
        <h1 className="text-[13px] tracking-wide mt-2 mb-7" style={{ color: "var(--tts-text)" }}>
          AUTHENTICATE TO ACCESS CONSOLE
        </h1>

        <label className="tts-label block mb-1.5">Username</label>
        <input
          className="w-full border px-3 py-2 mb-4 bg-transparent text-[13px]"
          style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoFocus
          required
        />

        <label className="tts-label block mb-1.5">Password</label>
        <input
          type="password"
          className="w-full border px-3 py-2 mb-6 bg-transparent text-[13px]"
          style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {error && (
          <p className="text-[11px] tracking-wide mb-4" style={{ color: "var(--tts-status-deserter)" }}>
            {error.toUpperCase()}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 text-[12px] tracking-wide disabled:opacity-60"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          {loading ? "SIGNING IN…" : "SIGN IN"}
        </button>

        <p className="text-[9px] tracking-wide mt-6 text-center" style={{ color: "var(--tts-text-faint)", opacity: 0.6 }}>
          SECURE · INTERNAL USE ONLY
        </p>
      </form>
    </div>
  );
}
