"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, staffGet, staffPost, staffToken } from "@/lib/api";
import {
  deliveryWarning,
  isWrongPin,
  triggerFailureMessage,
  type ChannelStat,
  type TriggerResult,
} from "@/lib/emergency";

const EVENT_BUTTONS = [
  { type: "FIRE", emoji: "🔥", label: "ไฟไหม้", color: "bg-red-600" },
  { type: "EVACUATE", emoji: "🟠", label: "แจ้งให้ออกจากร้าน", color: "bg-orange-500" },
  { type: "AVOID_AREA", emoji: "🟡", label: "หลีกเลี่ยงพื้นที่", color: "bg-amber-500" },
  { type: "SUSPICIOUS_OBJECT", emoji: "⚠️", label: "พบวัตถุต้องสงสัย", color: "bg-yellow-600" },
  { type: "BRAWL", emoji: "🚨", label: "เหตุทะเลาะวิวาท", color: "bg-rose-600" },
  { type: "EXTERNAL", emoji: "🌧️", label: "เหตุภายนอกร้าน", color: "bg-sky-600" },
  { type: "ALL_CLEAR", emoji: "✅", label: "กลับสู่ภาวะปกติ", color: "bg-green-600" },
  { type: "TEST", emoji: "🧪", label: "ทดสอบระบบ", color: "bg-slate-500" },
];

interface Summary {
  activeCheckIns: number;
  totalPeople: number;
  pushEnabled: number;
  lineEnabled: number;
  branchId: string;
}

interface Preview {
  eventType: string;
  template: { textTh: string; textEn: string };
  recipientCount: number;
  confirmMethod: string;
  cooldownRemaining: number;
}

const HOLD_MS = 3000;

function eventLabel(eventType: string): string {
  const button = EVENT_BUTTONS.find((item) => item.type === eventType);
  return button ? `${button.emoji} ${button.label}` : eventType;
}

export default function DashboardPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<TriggerResult | null>(null);
  // Two messages: the summary poll clears its own every 10 seconds, and must
  // never clear the one saying an alert was not sent.
  const [summaryError, setSummaryError] = useState("");
  const [error, setError] = useState("");
  const latestPreview = useRef(0);

  const loadSummary = useCallback(() => {
    staffGet<Summary>("/dashboard/summary")
      .then((response) => {
        setSummary(response.data);
        setSummaryError("");
      })
      .catch((err) => {
        // Anything else is told, not swallowed: a staff member without an
        // Alert Permission (403 AU-403-003) would otherwise stare at "สาขา …"
        // forever. The poll keeps running, so the page recovers on its own
        // once an admin grants the Permission.
        setSummaryError(summaryLoadMessage(err));
      });
  }, []);

  useEffect(() => {
    if (!staffToken()) {
      router.push("/login");
      return;
    }
    loadSummary();
    const timer = setInterval(loadSummary, 10000);
    return () => clearInterval(timer);
  }, [loadSummary, router]);

  const openPreview = useCallback(async (eventType: string) => {
    // Only the last button pressed may open the confirmation.
    const request = ++latestPreview.current;
    setError("");
    setResult(null);
    setPreview(null);
    try {
      const response = await staffGet<Preview>(`/emergency/preview?eventType=${eventType}`);
      if (request === latestPreview.current) setPreview(response.data);
    } catch (err) {
      if (request !== latestPreview.current) return;
      setError(err instanceof ApiError ? err.message : "ไม่สามารถโหลดข้อมูลได้");
    }
  }, []);

  return (
    <main className="mx-auto max-w-3xl p-4 md:p-6">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">🚨 Emergency Dashboard</h1>
          <p className="text-sm text-slate-500">สาขา {summary?.branchId ?? "…"}</p>
        </div>
        <nav className="flex gap-3 text-sm">
          <Link href="/dashboard/checkins" className="text-slate-600 underline">
            รายชื่อลูกค้า
          </Link>
          <Link href="/dashboard/history" className="text-slate-600 underline">
            ประวัติ
          </Link>
          <Link href="/admin" className="text-slate-600 underline">
            ตั้งค่า
          </Link>
        </nav>
      </header>

      <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="ลูกค้าที่อยู่ในร้าน" value={summary?.activeCheckIns} highlight />
        <StatCard label="จำนวนคนรวม" value={summary?.totalPeople} />
        <StatCard label="เปิด Web Push" value={summary?.pushEnabled} />
        <StatCard label="รับทาง LINE (LON)" value={summary?.lineEnabled} />
      </section>

      {summaryError && (
        <div className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{summaryError}</div>
      )}
      {error && (
        <div role="alert" className="mb-4 rounded-lg bg-red-600 p-4 font-bold text-white">
          {error}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {EVENT_BUTTONS.map((button) => (
          <button
            key={button.type}
            onClick={() => openPreview(button.type)}
            className={`${button.color} flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl p-4 text-white shadow-md active:scale-95`}
          >
            <span className="text-3xl">{button.emoji}</span>
            <span className="text-center text-sm font-bold">{button.label}</span>
          </button>
        ))}
      </section>

      {preview && (
        <ConfirmModal
          preview={preview}
          onClose={() => setPreview((current) => (current === preview ? null : current))}
          onSent={(triggerResult) => {
            setPreview((current) => (current === preview ? null : current));
            setError("");
            setResult(triggerResult);
            loadSummary();
          }}
          onError={setError}
        />
      )}

      {result && <ResultPanel result={result} />}

      <p className="mt-8 text-center text-xs text-slate-400">
        ระบบนี้เป็นช่องทางแจ้งเตือนเสริม — ใช้ไซเรนและระบบประกาศเสียงเป็นช่องทางหลักเสมอ
      </p>
    </main>
  );
}

// What the dashboard says when the Branch summary cannot be loaded. The API's
// own message is English and written for logs; the two answers a staff member
// can act on get their own words.
function summaryLoadMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return "ไม่สามารถโหลดข้อมูลสาขาได้";
  if (err.code === "AU-403-003") {
    return "คุณยังไม่มีสิทธิ์ Alert ในสาขาใด — ให้ผู้ดูแลระบบกำหนดสิทธิ์ (Permissions) ก่อนใช้งาน";
  }
  if (err.code === "AU-403-001") {
    return "สิทธิ์ Alert ของคุณถูกปิดใช้งาน — ติดต่อผู้ดูแลระบบ";
  }
  if (err.status >= 500) return "ระบบสิทธิ์ตอบไม่ได้ชั่วคราว — กำลังลองใหม่";
  return err.message || "ไม่สามารถโหลดข้อมูลสาขาได้";
}

function StatCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value?: number;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-4 shadow-sm ${highlight ? "bg-red-600 text-white" : "bg-white"}`}
    >
      <p className={`text-xs ${highlight ? "text-red-100" : "text-slate-500"}`}>{label}</p>
      <p className="text-2xl font-bold">{value ?? "…"}</p>
    </div>
  );
}

function ConfirmModal({
  preview,
  onClose,
  onSent,
  onError,
}: {
  preview: Preview;
  onClose: () => void;
  onSent: (result: TriggerResult) => void;
  onError: (message: string) => void;
}) {
  const [pin, setPin] = useState("");
  const [override, setOverride] = useState(false);
  const [sending, setSending] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [cooldown, setCooldown] = useState(preview.cooldownRemaining);
  const [pinError, setPinError] = useState("");
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const usePin = preview.confirmMethod === "PIN";
  const inCooldown = cooldown > 0 && !override;

  useEffect(() => {
    if (preview.cooldownRemaining <= 0) return;
    const endsAt = Date.now() + preview.cooldownRemaining * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, (endsAt - Date.now()) / 1000);
      setCooldown(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [preview.cooldownRemaining]);

  // A hold must not finish after the dialog is gone.
  useEffect(
    () => () => {
      if (holdTimer.current) clearInterval(holdTimer.current);
    },
    []
  );

  const send = useCallback(async () => {
    setSending(true);
    setPinError("");
    try {
      const response = await staffPost<TriggerResult>("/emergency/trigger", {
        eventType: preview.eventType,
        confirmMethod: preview.confirmMethod,
        pin: usePin ? pin : undefined,
        overrideCooldown: override && cooldown > 0,
      });
      onSent(response.data);
    } catch (err) {
      if (isWrongPin(err)) {
        setPin("");
        setPinError(triggerFailureMessage(err));
        onError(triggerFailureMessage(err)); // on the page too: the dialog may be closed by now
        return;
      }
      onError(triggerFailureMessage(err));
      onClose();
    } finally {
      setSending(false);
    }
  }, [preview, pin, usePin, override, cooldown, onSent, onError, onClose]);

  const startHold = useCallback((event: React.PointerEvent) => {
    if (event.button !== 0) return; // a right click is not a hold
    if (sending || inCooldown || holdTimer.current) return;
    const startedAt = Date.now();
    holdTimer.current = setInterval(() => {
      const progress = Math.min((Date.now() - startedAt) / HOLD_MS, 1);
      setHoldProgress(progress);
      if (progress >= 1 && holdTimer.current) {
        clearInterval(holdTimer.current);
        holdTimer.current = null;
        send();
      }
    }, 50);
  }, [sending, inCooldown, send]);

  const cancelHold = useCallback(() => {
    if (holdTimer.current) {
      clearInterval(holdTimer.current);
      holdTimer.current = null;
    }
    setHoldProgress(0);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6">
        <p className="text-2xl font-bold text-red-700">{eventLabel(preview.eventType)}</p>
        <h2 className="mt-1 text-lg font-bold">
          ยืนยันส่งข้อความถึงลูกค้า {preview.recipientCount} หมายเลข?
        </h2>
        <div className="mt-3 rounded-lg bg-slate-100 p-3 text-sm">
          <p>{preview.template.textTh}</p>
          <p className="mt-2 text-slate-500">{preview.template.textEn}</p>
        </div>
        {cooldown > 0 && (
          <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            เหตุการณ์เดิมเพิ่งถูกส่งไป — ส่งซ้ำได้ในอีก {Math.ceil(cooldown)} วินาที
            <label className="mt-2 flex items-center gap-2">
              <input
                type="checkbox"
                checked={override}
                onChange={(event) => setOverride(event.target.checked)}
              />
              <span>ยืนยันส่งซ้ำ (MANAGER ขึ้นไป — บันทึกลง audit log)</span>
            </label>
          </div>
        )}
        {pinError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {pinError}
          </p>
        )}
        {usePin && (
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
            placeholder="Emergency PIN (6 หลัก)"
            className="mt-3 w-full rounded-xl border border-slate-300 p-3 text-center font-mono text-xl"
          />
        )}
        <div className="mt-4 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl bg-slate-200 p-4 font-semibold"
          >
            ยกเลิก
          </button>
          {usePin ? (
            <button
              onClick={send}
              disabled={sending || pin.length !== 6 || inCooldown}
              className="flex-1 rounded-xl bg-red-600 p-4 font-bold text-white disabled:opacity-40"
            >
              {sending ? "กำลังส่ง…" : "ยืนยันส่ง"}
            </button>
          ) : (
            <button
              onPointerDown={startHold}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              onContextMenu={(event) => event.preventDefault()}
              disabled={sending || inCooldown}
              className="relative flex-1 touch-none select-none overflow-hidden rounded-xl bg-red-600 p-4 font-bold text-white disabled:opacity-40"
            >
              <span
                className="absolute inset-y-0 left-0 bg-red-900/60"
                style={{ width: `${holdProgress * 100}%` }}
              />
              <span className="relative">
                {sending ? "กำลังส่ง…" : "กดค้าง 3 วินาทีเพื่อส่ง"}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ResultPanel({ result }: { result: TriggerResult }) {
  const warning = deliveryWarning(result);
  return (
    <section className="mt-6 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold">
        ผลการส่ง — เหตุการณ์ {result.event.eventNo} (ผู้รับ {result.event.recipientCount} ราย)
      </h2>
      {warning && (
        <div role="alert" className="mt-3 rounded-lg bg-red-600 p-4 font-bold text-white">
          ⚠️ {warning}
        </div>
      )}
      <div className="mt-3 grid grid-cols-3 gap-3 text-center text-sm">
        <ChannelResult label="SMS" stat={result.channelSummary.sms} />
        <ChannelResult label="Web Push" stat={result.channelSummary.push} />
        <ChannelResult label="LINE" stat={result.channelSummary.line} />
      </div>
    </section>
  );
}

function ChannelResult({ label, stat }: { label: string; stat: ChannelStat }) {
  return (
    <div className="rounded-lg bg-slate-100 p-3">
      <p className="font-semibold">{label}</p>
      <p className="text-green-700">ส่งแล้ว {stat.sent}</p>
      <p className="text-red-600">ล้มเหลว {stat.failed}</p>
    </div>
  );
}
