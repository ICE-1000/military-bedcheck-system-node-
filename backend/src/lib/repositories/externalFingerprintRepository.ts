import { query, queryOne } from "../db/connection";

export interface ExternalTemplateRow {
  id: number;
  trainee_id: number;
  template_data: string;
  enrolled_at: string;
}

/**
 * ExternalFingerprintRepository — stores a backup copy of the fingerprint
 * template captured through the external USB scanner (e.g. ZK4500) via the
 * local fingerprint bridge service. The bridge does the real 1:N matching
 * against its own local device DB (see /fingerprint-bridge); this table is
 * the system-of-record backup and lets the bridge be re-synced if its local
 * cache is ever lost.
 */
export const ExternalFingerprintRepository = {
  async save(traineeId: number, templateData: string): Promise<ExternalTemplateRow> {
    const row = await queryOne<ExternalTemplateRow>(
      `INSERT INTO external_fingerprint_template (trainee_id, template_data)
       VALUES ($1, $2)
       ON CONFLICT (trainee_id) DO UPDATE SET template_data = EXCLUDED.template_data, enrolled_at = now()
       RETURNING *`,
      [traineeId, templateData]
    );
    if (!row) throw new Error("Failed to save external fingerprint template");
    return row;
  },

  async findByTraineeId(traineeId: number): Promise<ExternalTemplateRow | null> {
    return queryOne<ExternalTemplateRow>(
      `SELECT * FROM external_fingerprint_template WHERE trainee_id = $1`,
      [traineeId]
    );
  },

  async listAll(): Promise<ExternalTemplateRow[]> {
    return query<ExternalTemplateRow>(`SELECT * FROM external_fingerprint_template`);
  },
};
