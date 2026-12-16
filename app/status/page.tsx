"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, clearCustomerToken, customerGet, customerPost, customerToken, isFinalAnswer } from "@/lib/api";
import { isLikelyInAppBrowser, subscribeWebPush } from "@/lib/push";

interface MyStatus {
  checkInNo: string;
  branchId: string;
  tableNo: string;
  groupSize: number;
  phoneMasked: string;
  preferredLanguage: string;
  checkedInAt: string;
  expiresAt: string;
  status: string;
  channels: { sms: boolean; push: boolean; line: boolean };
  consent: { consentAt: string; privacyNoticeVersion: string };
}

export default function StatusPage() {
  const [status, setStatus] = useState<MyStatus | null>(null);
  const [state, setState] = useState<"loading" | "none" | "ready" | "unreachable">("loading");
  const [message, setMessage] = useState("");

  const [stale, setStale] = useState(false);

  const load = useCallback(() => {
    customerGet<MyStatus>("/public/me")
      .then((response) => {
        setStatus(response.data);
        setState("ready");
        setStale(false);
      })
      .catch((err) => {
        // Only a refusal ends the registration; a lost connection must not.
        if (!isFinalAnswer(err) && customerToken()) {
          setStale(true);
          setState((current) => (current === "ready" ? current : "unreachable"));
          return;
        }
        clearCustomerToken();
        setState("none");
      });
  }, []);

  useEffect(load, [load]);

  const checkout = useCallback(async () => {
    try {
      await customerPost("/public/me/checkout");
      setMessage("เช็กเอาต์เรียบร้อยแล้ว ขอบคุณที่ใช้บริการ");
      load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "เกิดข้อผิดพลาด");
    }
  }, [load]);

  const withdraw = useCallback(async () => {
    if (!window.confirm("ถอนความยินยอมและลบข้อมูลทั้งหมดทันที?")) return;
    try {
      await customerPost("/public/me/withdraw");
      clearCustomerToken();
      setMessage("ลบข้อมูลของท่านเรียบร้อยแล้ว");
      setState("none");
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "เกิดข้อผิดพลาด");
    }
  }, []);

  const enablePush = useCallback(async () => {
    const result = await subscribeWebPush();
    switch (result.status) {
      case "subscribed":
        load();
        break;
      case "unsupported":
        setMessage(
          isLikelyInAppBrowser()
            ? "เบราว์เซอร์ในแอป (เช่น LINE) ไม่รองรับการแจ้งเตือน — กรุณาเปิดลิงก์นี้ด้วย Safari หรือ Chrome"
            : "เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนผ่าน Browser",
        );
        break;
      case "denied":
        setMessage("ท่านปฏิเสธการอนุญาตแจ้งเตือน — เปิดได้ที่ตั้งค่าเบราว์เซอร์แล้วลองใหม่");
        break;
      case "error":
        setMessage(`เปิด Web Push ไม่สำเร็จ (${result.message})`);
        break;
    }
  }, [load]);

  if (state === "loading") {
    return <main className="p-6 text-center text-slate-500">กำลังโหลด…</main>;
  }
  if (state === "unreachable") {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <div className="text-4xl">📶</div>
        <h1 className="mt-4 text-xl font-bold">ติดต่อระบบไม่ได้</h1>
        <p className="mt-2 text-slate-600">การลงทะเบียนของท่านยังอยู่ กรุณาลองใหม่อีกครั้ง</p>
        <button onClick={load} className="mt-6 rounded-xl bg-red-600 px-6 py-3 font-bold text-white">
          ลองใหม่
        </button>
      </main>
    );
  }
  if (state === "none") {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <div className="text-4xl">ℹ️</div>
        <h1 className="mt-4 text-xl font-bold">ไม่พบการลงทะเบียน</h1>
        <p className="mt-2 text-slate-600">{message || "กรุณาสแกน QR Code ของร้านเพื่อลงทะเบียน"}</p>
        <Link href="/" className="mt-6 inline-block text-red-600 underline">
          กลับหน้าหลัก
        </Link>
      </main>
    );
  }

  const isActive = status?.status === "ACTIVE";

  return (
    <main className="mx-auto max-w-md p-6">
      <header className="mb-6 text-center">
        <div className="text-3xl">{isActive ? "🟢" : "⚪️"}</div>
        <h1 className="text-xl font-bold">
          {isActive ? "กำลังอยู่ในร้าน — รับการแจ้งเตือน" : "สิ้นสุดการรับแจ้งเตือนแล้ว"}
        </h1>
        <p className="text-sm text-slate-500">หมายเลขลงทะเบียน {status?.checkInNo}</p>
      </header>
      {message && (
        <div className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">{message}</div>
      )}
      {stale && (
        <div role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          โหลดสถานะล่าสุดไม่ได้ — ข้อมูลด้านล่างอาจไม่เป็นปัจจุบัน{" "}
          <button onClick={load} className="font-semibold underline">
            ลองใหม่
          </button>
        </div>
      )}
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <dt className="text-slate-500">สาขา</dt>
          <dd>{status?.branchId}</dd>
          <dt className="text-slate-500">โต๊ะ/โซน</dt>
          <dd>{status?.tableNo || "-"}</dd>
          <dt className="text-slate-500">จำนวนคน</dt>
          <dd>{status?.groupSize}</dd>
          <dt className="text-slate-500">เบอร์โทรศัพท์</dt>
          <dd>{status?.phoneMasked}</dd>
          <dt className="text-slate-500">เช็กอินเมื่อ</dt>
          <dd>{status && new Date(status.checkedInAt).toLocaleString("th-TH")}</dd>
          <dt className="text-slate-500">หมดอายุอัตโนมัติ</dt>
          <dd>{status && new Date(status.expiresAt).toLocaleString("th-TH")}</dd>
        </dl>
      </section>
      <section className="mt-4 rounded-xl bg-white p-4 shadow-sm text-sm">
        <p className="font-semibold">ช่องทางแจ้งเตือนที่เปิดอยู่</p>
        <ul className="mt-2 space-y-1">
          <li>
            🔔 Web Push — {status?.channels.push ? "เปิด" : "ปิด"}
            {!status?.channels.push && isActive && (
              <button onClick={enablePush} className="ml-2 text-red-600 underline">
                เปิดใช้งาน
              </button>
            )}
          </li>
          <li>📱 SMS — {status?.channels.sms ? "เปิด" : "ร้านไม่ได้เปิดใช้"}</li>
          <li>
            💬 LINE —{" "}
            {status?.channels.line
              ? "เปิด (ส่งตามเบอร์โทรศัพท์อัตโนมัติ)"
              : "ร้านไม่ได้เปิดใช้"}
          </li>
        </ul>
      </section>
      {isActive && (
        <button
          onClick={checkout}
          className="mt-6 w-full rounded-xl bg-slate-800 p-4 font-bold text-white"
        >
          เช็กเอาต์ — ออกจากร้านแล้ว
        </button>
      )}
      <section className="mt-6 rounded-xl bg-slate-100 p-4 text-xs text-slate-600">
        <p className="font-semibold">สิทธิของท่านตาม PDPA</p>
        <p className="mt-1">
          ข้อมูลถูกเก็บตาม Privacy Notice v{status?.consent.privacyNoticeVersion} และจะถูกลบอัตโนมัติตามเวลาที่แสดงด้านบน
        </p>
        <button onClick={withdraw} className="mt-2 text-red-600 underline">
          ถอนความยินยอมและลบข้อมูลทันที
        </button>
      </section>
    </main>
  );
}
