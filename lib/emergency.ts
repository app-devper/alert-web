import { ApiError } from "./api";

export interface ChannelStat {
  sent: number;
  delivered: number;
  failed: number;
}

export interface TriggerResult {
  event: { eventNo: string; recipientCount: number };
  channelSummary: { sms: ChannelStat; push: ChannelStat; line: ChannelStat };
}

const SERVER_ERROR = 500;
const UNKNOWN_OUTCOME =
  "ไม่ทราบผลการส่ง — เปิดหน้าประวัติเพื่อตรวจสอบก่อนส่งซ้ำ และใช้ระบบประกาศเสียงทันที";

const REFUSALS: Record<string, string> = {
  "EM-403-001": "คุณไม่มีสิทธิ์แจ้งเหตุประเภทนี้",
  "EM-423-001": "PIN ถูกล็อกเพราะกรอกผิดหลายครั้ง",
  "EM-409-001": "เหตุเดียวกันเพิ่งถูกส่งไป — เปิดใหม่เพื่อดูเวลาที่ส่งซ้ำได้",
  "AU-503-001": "ระบบยืนยันตัวตนขัดข้องชั่วคราว",
  "AU-503-002": "ระบบสิทธิ์ขัดข้องชั่วคราว",
};

/** The API shares EM-403-002 between a wrong PIN and test mode's role check. */
export function isWrongPin(err: unknown): boolean {
  return err instanceof ApiError && err.code === "EM-403-002" && err.message === "invalid PIN";
}

/** What staff are told when an alert was not confirmed as sent. */
export function triggerFailureMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return UNKNOWN_OUTCOME;
  if (isWrongPin(err)) return "PIN ไม่ถูกต้อง — ยังไม่ได้ส่ง ลองใหม่อีกครั้ง";
  const refusal = REFUSALS[err.code];
  if (!refusal && err.status >= SERVER_ERROR) return UNKNOWN_OUTCOME;
  return `ยังไม่ได้ส่ง: ${refusal ?? err.message}`;
}

/** A warning when an alert reached nobody, or null when a channel got through. */
export function deliveryWarning({ event, channelSummary }: TriggerResult): string | null {
  if (event.recipientCount === 0) return "ไม่มีผู้รับในระบบ — ใช้ระบบประกาศเสียงทันที!";
  const sent = channelSummary.sms.sent + channelSummary.push.sent + channelSummary.line.sent;
  return sent === 0 ? "ส่งไม่สำเร็จทั้งหมด — ใช้ระบบประกาศเสียงทันที!" : null;
}
