"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { initials } from "@/lib/format";
import { MeContext, ROLE_LABEL, displayName, type Me } from "@/lib/session";
import { Icon, type IconName } from "@/components/console/Icon";
import "./console.css";

const NAV: { section: string; items: { href: string; label: string; icon: IconName; adminOnly?: boolean }[] }[] = [
  {
    section: "Operations",
    items: [
      { href: "/admin", label: "Dashboard", icon: "dashboard" },
      { href: "/admin/trainees", label: "Trainees", icon: "users" },
      { href: "/admin/trainees/new", label: "Register trainee", icon: "userPlus" },
      { href: "/admin/flags", label: "Status flags", icon: "flag" },
    ],
  },
  {
    section: "Bed check",
    items: [
      { href: "/admin/schedule", label: "Schedule", icon: "clock" },
      { href: "/admin/sitrep", label: "SITREP", icon: "report" },
    ],
  },
  {
    section: "Administration",
    items: [
      { href: "/admin/users", label: "Users", icon: "shield", adminOnly: true },
      { href: "/admin/network", label: "Network access", icon: "wifi" },
      { href: "/admin/account", label: "My account", icon: "user" },
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/admin/trainees") return pathname === href || /^\/admin\/trainees\/\d+/.test(pathname);
  return pathname === href || pathname.startsWith(href + "/");
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    api("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.authenticated) setMe({ userId: data.userId, username: data.username, role: data.role, rank: data.rank ?? null, fullName: data.fullName ?? null });
        else router.replace("/");
      })
      .catch(() => router.replace("/"));
  }, [router]);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }

  if (!me) {
    return (
      <div className="console" style={{ display: "grid", placeItems: "center", gridTemplateColumns: "1fr" }}>
        <p style={{ color: "#556158", fontSize: 14 }}>Verifying your session…</p>
      </div>
    );
  }

  return (
    <MeContext.Provider value={me}>
    <div className="console">
      <div className="c-strip">
        <span>
          <b>Zambia Air Force</b> · Technical Training School
        </span>
        <span className="num">
          {now?.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          {" · "}
          <b>{now?.toLocaleTimeString("en-GB", { hour12: false })}</b>
        </span>
      </div>

      <header className="c-masthead">
        <Link href="/admin" className="c-brand">
          <Image src="/images/tts-crest.webp" alt="" width={400} height={403} unoptimized priority />
          <div>
            <p>Trainee Bed Check System</p>
            <p>Duty Officer Console</p>
          </div>
        </Link>
        <div className="c-operator">
          <Link href="/admin/account" className="who" title="My account">
            {displayName(me)}
            <span>{ROLE_LABEL[me.role] ?? "Duty Officer"}</span>
          </Link>
          <span className="c-avatar" aria-hidden>
            {initials(me.fullName || me.username)}
          </span>
          <button type="button" className="c-btn c-btn--sm" onClick={logout}>
            <Icon name="logout" />
            Sign out
          </button>
        </div>
      </header>

      <aside className="c-side">
        <div className="c-side-arms">
          <Image src="/images/zambia-coat-of-arms.png" alt="Coat of arms of Zambia" width={365} height={421} unoptimized priority />
          <p>The Republic of Zambia</p>
        </div>
        {NAV.map((group) => (
          <div key={group.section}>
            <h2>{group.section}</h2>
            <nav className="c-nav">
              {group.items.filter((item) => !item.adminOnly || me.role === "admin").map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        ))}
        <div className="c-side-foot">
          <p>Trainees scan in on the scan page.</p>
          <Link href="/" target="_blank" className="inline-flex items-center gap-1 mt-1">
            Open scan page <Icon name="arrowRight" size={14} />
          </Link>
        </div>
      </aside>

      <main className="c-main">{children}</main>
    </div>
    </MeContext.Provider>
  );
}
