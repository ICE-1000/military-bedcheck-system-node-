import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type VerifiedRegistrationResponse,
  type VerifiedAuthenticationResponse,
} from "@simplewebauthn/server";
import type {
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
} from "@simplewebauthn/server";
import { WebAuthnCredentialRepository } from "../repositories/webauthnCredentialRepository";
import { TraineeRepository } from "../repositories/traineeRepository";

function rpID(): string {
  return process.env.WEBAUTHN_RP_ID || "localhost";
}
function rpName(): string {
  return process.env.WEBAUTHN_RP_NAME || "TTS Bed Check System";
}
function origin(): string {
  return process.env.WEBAUTHN_ORIGIN || "http://localhost:3000";
}

/**
 * WebAuthnService — enrolls and verifies biometric credentials using
 * whichever fingerprint (or other platform biometric) sensor the current
 * device has built in: Windows Hello, Touch ID, Android fingerprint, etc.
 * This is the "whichever device it's on" scan option, additional to the
 * external USB scanner bridge.
 */
export const WebAuthnService = {
  async getRegistrationOptions(traineeId: number) {
    const trainee = await TraineeRepository.findById(traineeId);
    if (!trainee) throw new Error("Trainee not found");

    const existing = await WebAuthnCredentialRepository.listForTrainee(traineeId);
    if (existing.length) {
      throw new Error(`${trainee.name} already has a fingerprint enrolled on a device sensor. Remove it first to enrol a new one.`);
    }

    const options = await generateRegistrationOptions({
      rpName: rpName(),
      rpID: rpID(),
      userName: trainee.svc_no,
      userDisplayName: trainee.name,
      attestationType: "none",
      // Require a platform authenticator (built-in sensor) with a resident
      // (discoverable) key so the kiosk can identify the trainee from the
      // fingerprint alone, without asking who they are first.
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "required",
        userVerification: "required",
      },
      excludeCredentials: existing.map((c) => ({ id: c.credential_id })),
    });

    return options;
  },

  async verifyRegistration(
    traineeId: number,
    response: RegistrationResponseJSON,
    expectedChallenge: string
  ): Promise<VerifiedRegistrationResponse> {
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin(),
      expectedRPID: rpID(),
    });

    if (verification.verified && verification.registrationInfo) {
      const { credential, credentialDeviceType, credentialBackedUp } =
        verification.registrationInfo;
      await WebAuthnCredentialRepository.save({
        traineeId,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64"),
        counter: credential.counter,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        transports: credential.transports ? credential.transports.join(",") : null,
      });
    }

    return verification;
  },

  /** Usernameless (discoverable-credential) options for the kiosk scan window. */
  async getAuthenticationOptions() {
    return generateAuthenticationOptions({
      rpID: rpID(),
      userVerification: "required",
      // No allowCredentials — the browser/OS shows whichever enrolled
      // fingerprint credentials are discoverable on this device.
    });
  },

  async verifyAuthentication(
    response: AuthenticationResponseJSON,
    expectedChallenge: string
  ): Promise<{ verification: VerifiedAuthenticationResponse; traineeId: number }> {
    const stored = await WebAuthnCredentialRepository.findByCredentialId(response.id);
    if (!stored) throw new Error("Unrecognised fingerprint credential");

    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin(),
      expectedRPID: rpID(),
      credential: {
        id: stored.credential_id,
        publicKey: new Uint8Array(Buffer.from(stored.public_key, "base64")),
        counter: stored.counter,
        transports: stored.transports
          ? (stored.transports.split(",") as AuthenticatorTransportFuture[])
          : undefined,
      },
    });

    if (verification.verified) {
      await WebAuthnCredentialRepository.updateCounter(
        stored.credential_id,
        verification.authenticationInfo.newCounter
      );
    }

    return { verification, traineeId: stored.trainee_id };
  },
};
