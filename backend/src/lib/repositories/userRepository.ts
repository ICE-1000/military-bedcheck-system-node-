import { query, queryOne } from "../db/connection";
import type { UserAccount } from "../types";

export const UserRepository = {
  async findByUsername(username: string): Promise<UserAccount | null> {
    return queryOne<UserAccount>(`SELECT * FROM user_account WHERE username = $1`, [username]);
  },

  async findById(id: number): Promise<UserAccount | null> {
    return queryOne<UserAccount>(`SELECT * FROM user_account WHERE id = $1`, [id]);
  },

  async create(username: string, passwordHash: string, role = "duty_officer"): Promise<UserAccount> {
    const row = await queryOne<UserAccount>(
      `INSERT INTO user_account (username, password_hash, role) VALUES ($1, $2, $3) RETURNING *`,
      [username, passwordHash, role]
    );
    if (!row) throw new Error("Failed to create user");
    return row;
  },

  async listAll(): Promise<UserAccount[]> {
    return query<UserAccount>(`SELECT * FROM user_account ORDER BY username ASC`);
  },
};
