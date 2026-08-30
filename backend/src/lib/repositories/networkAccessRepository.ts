import { query, queryOne } from "../db/connection";

export interface AllowedNetworkRow {
  id: number;
  cidr: string;
  label: string;
  added_by: number | null;
  created_at: string;
}

/**
 * NetworkAccessRepository — Repository pattern for the camp WiFi
 * allowlist. Scans (built-in device or external scanner) are only
 * accepted from an IP address that falls within one of these ranges.
 */
export const NetworkAccessRepository = {
  async listAll(): Promise<AllowedNetworkRow[]> {
    return query<AllowedNetworkRow>(`SELECT * FROM allowed_network ORDER BY created_at DESC`);
  },

  async save(cidr: string, label: string, addedBy: number): Promise<AllowedNetworkRow> {
    const row = await queryOne<AllowedNetworkRow>(
      `INSERT INTO allowed_network (cidr, label, added_by)
       VALUES ($1::cidr, $2, $3)
       ON CONFLICT (cidr) DO UPDATE SET label = EXCLUDED.label
       RETURNING *`,
      [cidr, label, addedBy]
    );
    if (!row) throw new Error("Failed to save allowed network");
    return row;
  },

  async remove(id: number): Promise<void> {
    await query(`DELETE FROM allowed_network WHERE id = $1`, [id]);
  },

  /**
   * Returns the matching network's label if `ip` falls within any
   * allowlisted CIDR, or null otherwise. Uses Postgres's native inet
   * containment operator (<<=) rather than JS-side IP math.
   */
  async findMatchForIp(ip: string): Promise<{ label: string } | null> {
    return queryOne<{ label: string }>(
      `SELECT label FROM allowed_network WHERE $1::inet <<= cidr LIMIT 1`,
      [ip]
    );
  },

  async count(): Promise<number> {
    const row = await queryOne<{ count: string }>(`SELECT COUNT(*)::text AS count FROM allowed_network`);
    return row ? parseInt(row.count, 10) : 0;
  },
};
