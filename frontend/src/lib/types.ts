export interface TraineeRow {
  id: number;
  svc_no: string;
  name: string;
  rank_name: string;
  room_no: string;
  hostel: string | null;
  gender: "ZAF" | "ZWAF";
  current_status: string;
  unexplained_miss_count: number;
  created_at: string;
  device_enrolled?: boolean;
  scanner_enrolled?: boolean;
  last_scanned?: string | null;
}

export interface FlagRow {
  id: number;
  trainee_id: number;
  flag_type: string;
  start_date: string;
  end_date: string;
  created_at: string;
  trainee_name: string;
  svc_no: string;
  rank_name: string;
  room_no: string;
  hostel: string | null;
  authorized_by_name: string | null;
}

export interface Session {
  session_date: string;
  day_type: "WEEKDAY" | "WEEKEND";
  window_start: string;
  window_end: string;
  late_window_end: string;
  is_manual_override: boolean;
  status: string;
}

export interface BridgeHealth {
  scannerReady: boolean;
  scanner: string | null;
  detail: string;
  enrolled: number;
  syncError: string | null;
  enrolling?: boolean;
  enrollScans?: number;
  enrollPhase?: "place" | "lift";
  enrollPresses?: number;
}

export const BRIDGE_URL = process.env.NEXT_PUBLIC_FINGERPRINT_BRIDGE_URL || "http://localhost:8001";

export function enrolment(t: TraineeRow): "both" | "scanner" | "device" | "none" {
  if (t.scanner_enrolled && t.device_enrolled) return "both";
  if (t.scanner_enrolled) return "scanner";
  if (t.device_enrolled) return "device";
  return "none";
}
