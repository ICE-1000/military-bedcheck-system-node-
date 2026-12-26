export type Gender = "ZAF" | "ZWAF";

export type AttendanceStatus =
  | "PRESENT"
  | "LATE"
  | "GUARD"
  | "PASS"
  | "SICK"
  | "ON_MISSION"
  | "ON_RECESS"
  | "ABSENT"
  | "AWOL" // Absent Without Leave: 3 to 20 consecutive unexplained absences
  | "DESERTER" // 21 or more consecutive unexplained absences
  | "UNKNOWN";

export type FlagType = "GUARD" | "PASS" | "SICK" | "ON_MISSION" | "ON_RECESS";

export type ScanSource = "DEVICE_BUILTIN" | "EXTERNAL_SCANNER" | "SYSTEM";

export type DayType = "WEEKDAY" | "WEEKEND";

export interface Rank {
  id: number;
  name: string;
}

export interface Room {
  id: number;
  room_no: string;
  hostel: string | null;
  capacity: number;
}

export interface Trainee {
  id: number;
  svc_no: string;
  name: string;
  rank_id: number;
  room_id: number;
  gender: Gender;
  photo_path: string | null;
  current_status: AttendanceStatus;
  unexplained_miss_count: number;
  created_at: string;
}

export interface TraineeWithRefs extends Trainee {
  rank_name: string;
  room_no: string;
  hostel: string | null;
}

export type UserRole = "admin" | "duty_officer";

export interface UserAccount {
  id: number;
  username: string;
  password_hash: string;
  role: UserRole;
  rank: string | null;
  full_name: string | null;
  active: boolean;
  last_login_at: string | null;
  created_by: number | null;
  created_at: string;
}

export interface BedCheckSession {
  id: number;
  session_date: string;
  day_type: DayType;
  window_start: string;
  window_end: string;
  late_window_end: string;
  is_manual_override: boolean;
  overridden_by: number | null;
  status: "OPEN" | "CLOSED";
}

export interface AttendanceRecord {
  id: number;
  trainee_id: number;
  session_id: number;
  timestamp_scanned: string | null;
  status: AttendanceStatus;
  remarks: string | null;
  scan_source: ScanSource | null;
  created_at: string;
}

export interface StatusFlagRow {
  id: number;
  trainee_id: number;
  flag_type: FlagType;
  start_date: string;
  end_date: string;
  authorized_by: number | null;
  created_at: string;
}

export interface WebAuthnCredentialRow {
  id: number;
  trainee_id: number;
  credential_id: string;
  public_key: string;
  counter: number;
  device_type: string | null;
  backed_up: boolean;
  transports: string | null;
  created_at: string;
}
