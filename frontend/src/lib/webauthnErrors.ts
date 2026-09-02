/**
 * Browsers report WebAuthn failures as DOMExceptions with technical
 * names/messages (often including a W3C spec URL) that are unhelpful to
 * show a trainee on a kiosk screen or a Duty Officer during enrollment.
 * This maps the common cases to plain language; anything unrecognised
 * falls back to the raw error message.
 */
export function friendlyWebAuthnError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    const name = (err as { name: string }).name;
    switch (name) {
      case "NotAllowedError":
        return "Scan cancelled or timed out";
      case "InvalidStateError":
        return "This fingerprint is already enrolled";
      case "SecurityError":
        return "Security error — this page must be served over HTTPS (or localhost)";
      case "AbortError":
        return "Scan cancelled";
      case "NotSupportedError":
        return "This device has no compatible fingerprint sensor";
      case "ConstraintError":
        return "The fingerprint sensor could not satisfy the request — try again";
      default:
        break;
    }
  }
  return err instanceof Error ? err.message : "Scan failed";
}
