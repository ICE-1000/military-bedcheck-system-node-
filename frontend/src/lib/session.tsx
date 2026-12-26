"use client";

import { createContext, useContext } from "react";

export type Role = "admin" | "duty_officer";

export interface Me {
  userId: number;
  username: string;
  role: Role;
  rank: string | null;
  fullName: string | null;
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrator",
  duty_officer: "Duty Officer",
};

export function displayName(u: { username: string; rank?: string | null; fullName?: string | null }): string {
  return u.fullName ? [u.rank, u.fullName].filter(Boolean).join(" ") : u.username;
}

export const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() is only available inside the console");
  return me;
}
