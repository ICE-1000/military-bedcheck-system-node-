import { query, queryOne } from "../db/connection";

export interface ExternalTemplateRow {
  id: number;
  trainee_id: number;
  template_data: string;
  enrolled_at: string;
}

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

  async findOtherOwner(traineeId: number, templateData: string): Promise<{ trainee_id: number } | null> {
    return queryOne<{ trainee_id: number }>(
      `SELECT trainee_id FROM external_fingerprint_template WHERE template_data = $1 AND trainee_id <> $2 LIMIT 1`,
      [templateData, traineeId]
    );
  },

  async deleteForTrainee(traineeId: number): Promise<number> {
    const rows = await query(`DELETE FROM external_fingerprint_template WHERE trainee_id = $1 RETURNING id`, [traineeId]);
    return rows.length;
  },

  async listAll(): Promise<ExternalTemplateRow[]> {
    return query<ExternalTemplateRow>(`SELECT * FROM external_fingerprint_template`);
  },
};
