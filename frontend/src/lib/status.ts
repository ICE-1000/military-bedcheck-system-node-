export type Tone = "green" | "amber" | "red" | "solidred" | "black" | "blue" | "grey";

export const STATUS: Record<string, { label: string; tone: Tone; group: StatusGroup }> = {
  PRESENT: { label: "Present", tone: "green", group: "present" },
  LATE: { label: "Late", tone: "amber", group: "late" },
  GUARD: { label: "Guard duty", tone: "blue", group: "excused" },
  PASS: { label: "On pass", tone: "blue", group: "excused" },
  SICK: { label: "Sick", tone: "blue", group: "excused" },
  ON_MISSION: { label: "On mission", tone: "blue", group: "excused" },
  ON_RECESS: { label: "On recess", tone: "blue", group: "excused" },
  ABSENT: { label: "Absent", tone: "red", group: "absent" },
  AWOL: { label: "AWOL", tone: "solidred", group: "awol" }, // Absent Without Leave: 3–20 days in a row
  DESERTER: { label: "Deserter", tone: "black", group: "deserter" }, // 21 days or more in a row
  UNKNOWN: { label: "Not recorded", tone: "grey", group: "unknown" },
};

export type StatusGroup = "present" | "late" | "excused" | "absent" | "awol" | "deserter" | "unknown";

export const STATUS_GROUPS: { key: StatusGroup; label: string; tone: string }[] = [
  { key: "present", label: "Present", tone: "#1e7a3e" },
  { key: "late", label: "Late", tone: "#c98200" },
  { key: "excused", label: "Excused (flagged)", tone: "#1d4b75" },
  { key: "absent", label: "Absent", tone: "#d2464a" },
  { key: "awol", label: "AWOL", tone: "#8c0f13" },
  { key: "deserter", label: "Deserter", tone: "#1f1f1f" },
  { key: "unknown", label: "Not recorded", tone: "#a5ada6" },
];

export function statusOf(code: string | null | undefined) {
  return STATUS[code ?? "UNKNOWN"] ?? { label: code ?? "—", tone: "grey" as Tone, group: "unknown" as StatusGroup };
}

export const FLAG_TYPES = [
  { value: "GUARD", label: "Guard duty" },
  { value: "PASS", label: "Pass" },
  { value: "SICK", label: "Sick" },
  { value: "ON_MISSION", label: "On mission" },
  { value: "ON_RECESS", label: "On recess" },
];

export function flagLabel(code: string): string {
  return FLAG_TYPES.find((f) => f.value === code)?.label ?? code;
}

export const SCAN_SOURCE: Record<string, string> = {
  DEVICE_BUILTIN: "Device sensor",
  EXTERNAL_SCANNER: "USB reader",
  SYSTEM: "System",
};
