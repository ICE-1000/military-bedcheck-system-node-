import { query, queryOne } from "../db/connection";
import type { WebAuthnCredentialRow } from "../types";

export interface SaveCredentialInput {
  traineeId: number;
  credentialId: string;
  publicKey: string;
  counter: number;
  deviceType?: string | null;
  backedUp?: boolean;
  transports?: string | null;
}

/**
 * WebAuthnCredentialRepository — stores biometric credentials enrolled via
 * whichever device's own fingerprint sensor the Duty Officer/kiosk PC has
 * (Windows Hello, Touch ID, Android fingerprint, security keys, etc.).
 * This backs the "whichever device it's on" scan option.
 */
export const WebAuthnCredentialRepository = {
  async save(input: SaveCredentialInput): Promise<WebAuthnCredentialRow> {
    const row = await queryOne<WebAuthnCredentialRow>(
      `INSERT INTO webauthn_credential
        (trainee_id, credential_id, public_key, counter, device_type, backed_up, transports)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        input.traineeId,
        input.credentialId,
        input.publicKey,
        input.counter,
        input.deviceType ?? null,
        input.backedUp ?? false,
        input.transports ?? null,
      ]
    );
    if (!row) throw new Error("Failed to save WebAuthn credential");
    return row;
  },

  async findByCredentialId(credentialId: string): Promise<WebAuthnCredentialRow | null> {
    return queryOne<WebAuthnCredentialRow>(
      `SELECT * FROM webauthn_credential WHERE credential_id = $1`,
      [credentialId]
    );
  },

  async deleteForTrainee(traineeId: number): Promise<number> {
    const rows = await query(`DELETE FROM webauthn_credential WHERE trainee_id = $1 RETURNING id`, [traineeId]);
    return rows.length;
  },

  async listForTrainee(traineeId: number): Promise<WebAuthnCredentialRow[]> {
    return query<WebAuthnCredentialRow>(
      `SELECT * FROM webauthn_credential WHERE trainee_id = $1`,
      [traineeId]
    );
  },

  async updateCounter(credentialId: string, counter: number): Promise<void> {
    await query(`UPDATE webauthn_credential SET counter = $1 WHERE credential_id = $2`, [
      counter,
      credentialId,
    ]);
  },
};
