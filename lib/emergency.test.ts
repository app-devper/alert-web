import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { deliveryWarning, isWrongPin, triggerFailureMessage } from "./emergency";

const stat = (sent: number) => ({ sent, delivered: 0, failed: 0 });
const result = (recipientCount: number, sms: number, push = 0, line = 0) => ({
  event: { eventNo: "EM-1", recipientCount },
  channelSummary: { sms: stat(sms), push: stat(push), line: stat(line) },
});

describe("triggerFailureMessage", () => {
  it("says the outcome is unknown when no answer came back", () => {
    expect(triggerFailureMessage(new TypeError("Failed to fetch"))).toContain("ไม่ทราบผล");
    expect(triggerFailureMessage(new ApiError("UNKNOWN", "Bad Gateway", 502))).toContain("ไม่ทราบผล");
  });
  it("says in Thai why the API refused", () => {
    expect(triggerFailureMessage(new ApiError("EM-403-002", "invalid PIN", 403))).toContain("PIN ไม่ถูกต้อง");
    expect(triggerFailureMessage(new ApiError("EM-423-001", "PIN locked", 423))).toContain("ถูกล็อก");
    expect(triggerFailureMessage(new ApiError("EM-409-001", "same event", 409))).toContain("เพิ่งถูกส่ง");
    expect(triggerFailureMessage(new ApiError("EM-403-001", "not allowed", 403))).toContain("ไม่มีสิทธิ์");
  });
  it("always says the alert was not confirmed sent", () => {
    expect(triggerFailureMessage(new ApiError("TP-404-001", "no active template", 404))).toContain("ยังไม่ได้ส่ง");
  });
});

describe("isWrongPin", () => {
  it("tells a wrong PIN from the other refusal that shares its code", () => {
    expect(isWrongPin(new ApiError("EM-403-002", "invalid PIN", 403))).toBe(true);
    expect(isWrongPin(new ApiError("EM-403-002", "test mode requires MANAGER or above", 403))).toBe(false);
  });
});

describe("deliveryWarning", () => {
  it("warns when nobody was reached", () => {
    expect(deliveryWarning(result(3, 0))).toContain("ไม่สำเร็จทั้งหมด");
    expect(deliveryWarning(result(0, 0))).toContain("ไม่มีผู้รับ");
  });
  it("is silent when a channel got through", () => {
    expect(deliveryWarning(result(3, 0, 1))).toBeNull();
  });
});
