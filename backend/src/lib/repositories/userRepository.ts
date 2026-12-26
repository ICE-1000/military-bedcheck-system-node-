import { query, queryOne } from "../db/connection";
import type { UserAccount, UserRole } from "../types";

export interface UserSummary {
  id: number;
  username: string;
  rank: string | null;
  full_name: string | null;
  role: UserRole;
  active: boolean;
  last_login_at: string | null;
  created_at: string;
  created_by_name: string | null;
}

const SUMMARY = `u.id, u.username, u.rank, u.full_name, u.role, u.active, u.last_login_at, u.created_at,
  c.username AS created_by_name`;

export const UserRepository = {
  async findByUsername(username: string): Promise<UserAccount | null> {
    return queryOne<UserAccount>(`SELECT * FROM user_account WHERE lower(username) = lower($1)`, [username]);
  },

  async findById(id: number): Promise<UserAccount | null> {
    return queryOne<UserAccount>(`SELECT * FROM user_account WHERE id = $1`, [id]);
  },

  async create(
    username: string,
    passwordHash: string,
    role: UserRole = "duty_officer",
    fullName: string | null = null,
    createdBy: number | null = null,
    rank: string | null = null
  ): Promise<UserAccount> {
    const row = await queryOne<UserAccount>(
      `INSERT INTO user_account (username, password_hash, role, full_name, created_by, rank)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [username, passwordHash, role, fullName, createdBy, rank]
    );
    if (!row) throw new Error("Failed to create user");
    return row;
  },

  async listAll(): Promise<UserSummary[]> {
    return query<UserSummary>(
      `SELECT ${SUMMARY} FROM user_account u LEFT JOIN user_account c ON c.id = u.created_by
       ORDER BY u.active DESC, u.role ASC, u.username ASC`
    );
  },

  async update(id: number, changes: { role?: UserRole; active?: boolean; fullName?: string | null }) {
    return queryOne<UserAccount>(
      `UPDATE user_account SET
         role = COALESCE($2, role),
         active = COALESCE($3, active),
         full_name = CASE WHEN $4::boolean THEN $5 ELSE full_name END
       WHERE id = $1 RETURNING *`,
      [id, changes.role ?? null, changes.active ?? null, changes.fullName !== undefined, changes.fullName ?? null]
    );
  },

  async setPassword(id: number, passwordHash: string) {
    await query(`UPDATE user_account SET password_hash = $2 WHERE id = $1`, [id, passwordHash]);
  },

  async recordLogin(id: number) {
    await query(`UPDATE user_account SET last_login_at = now() WHERE id = $1`, [id]);
  },

  async countActiveAdmins(): Promise<number> {
    const row = await queryOne<{ n: string }>(`SELECT count(*) AS n FROM user_account WHERE role = 'admin' AND active`);
    return Number(row?.n ?? 0);
  },
};
