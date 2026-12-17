"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, staffGet, staffPut } from "@/lib/api";

interface MaskedConfig {
  smsEnabled: boolean;
  lineEnabled: boolean;
  smsApiUrl: string;
  smsBalanceUrl: string;
  smsSenderId: string;
  smsApiKeyMasked: string;
  hasSmsApiSecret: boolean;
  hasSmsWebhookSecret: boolean;
  lineTokenMasked: string;
  hasLineChannelSecret: boolean;
}

interface ConfigForm {
  smsEnabled: boolean;
  lineEnabled: boolean;
  smsApiUrl: string;
  smsBalanceUrl: string;
  smsSenderId: string;
  smsApiKey: string;
  smsApiSecret: string;
  smsWebhookSecret: string;
  lineChannelToken: string;
  lineChannelSecret: string;
}

const EMPTY_FORM: ConfigForm = {
  smsEnabled: false,
  lineEnabled: false,
  smsApiUrl: "",
  smsBalanceUrl: "",
  smsSenderId: "",
  smsApiKey: "",
  smsApiSecret: "",
  smsWebhookSecret: "",
  lineChannelToken: "",
  lineChannelSecret: "",
};

export default function MessagingConfigTab({
  onMessage,
}: {
  onMessage: (m: string) => void;
}) {
  const [masked, setMasked] = useState<MaskedConfig | null>(null);
  const [form, setForm] = useState<ConfigForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(() => {
    staffGet<MaskedConfig>("/admin/messaging-config")
      .then((response) => {
        setMasked(response.data);
        setLoadFailed(false);
        setForm((current) => ({
          ...current,
          smsEnabled: response.data.smsEnabled,
          lineEnabled: response.data.lineEnabled,
          smsApiUrl: response.data.smsApiUrl,
          smsBalanceUrl: response.data.smsBalanceUrl,
          smsSenderId: response.data.smsSenderId,
        }));
      })
      .catch((err) => {
        setLoadFailed(true);
        onMessage(err instanceof ApiError ? err.message : "โหลดไม่สำเร็จ");
      });
  }, [onMessage]);

  useEffect(load, [load]);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      await staffPut("/admin/messaging-config", form);
      onMessage("บันทึกการตั้งค่า SMS & LINE เรียบร้อย");
      setForm((current) => ({
        ...current,
        smsApiKey: "",
        smsApiSecret: "",
        smsWebhookSecret: "",
        lineChannelToken: "",
        lineChannelSecret: "",
      }));
      load();
    } catch (err) {
      onMessage(err instanceof ApiError ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }, [form, load, onMessage]);

  const setField = useCallback(
    (field: keyof ConfigForm) => (event: React.ChangeEvent<HTMLInputElement>) =>
      setForm((current) => ({ ...current, [field]: event.target.value })),
    []
  );

  // Saving the empty form would switch SMS and LINE off and clear the gateway.
  if (!masked && loadFailed) {
    const retry = () => {
      onMessage("");
      setLoadFailed(false);
      load();
    };
    return (
      <button onClick={retry} className="text-slate-600 underline">
        โหลดการตั้งค่าไม่สำเร็จ — ลองใหม่
      </button>
    );
  }
  if (!masked) return <p className="text-slate-500">กำลังโหลด…</p>;

  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <p className="font-semibold">ช่องทางแจ้งเตือน</p>
        <p className="mt-1 text-xs text-slate-500">
          🔔 Web Push เปิดใช้งานเสมอ (ไม่มีค่าใช้จ่าย) — SMS และ LINE เป็นช่องทางเสริมที่มีค่าใช้จ่ายต่อข้อความ
          เปิดใช้เมื่อตั้งค่า gateway/OA ด้านล่างแล้ว
        </p>
        <label className="mt-3 flex items-center gap-3">
          <input
            type="checkbox"
            checked={form.smsEnabled}
            onChange={(event) =>
              setForm((current) => ({ ...current, smsEnabled: event.target.checked }))
            }
            className="h-5 w-5"
          />
          <span className="font-medium">📱 เปิดส่ง SMS</span>
        </label>
        <label className="mt-2 flex items-center gap-3">
          <input
            type="checkbox"
            checked={form.lineEnabled}
            onChange={(event) =>
              setForm((current) => ({ ...current, lineEnabled: event.target.checked }))
            }
            className="h-5 w-5"
          />
          <span className="font-medium">💬 เปิดส่ง LINE (LON)</span>
        </label>
      </div>

      <div className="rounded-xl bg-white p-4 shadow-sm">
        <p className="font-semibold">SMS Gateway ของร้าน (แยกต่อ client)</p>
        <p className="mt-1 text-xs text-slate-500">
          ค่าที่เว้นว่างจะใช้ค่ากลางของระบบ; ช่อง secret เว้นว่าง = คงค่าเดิม
        </p>
        <label className="mt-3 block">
          <span className="font-medium">API URL</span>
          <input
            value={form.smsApiUrl}
            onChange={setField("smsApiUrl")}
            placeholder="https://api.thaibulksms.com/..."
            className="mt-1 w-full rounded-xl border border-slate-300 p-3"
          />
        </label>
        <label className="mt-2 block">
          <span className="font-medium">Balance URL</span>
          <input
            value={form.smsBalanceUrl}
            onChange={setField("smsBalanceUrl")}
            className="mt-1 w-full rounded-xl border border-slate-300 p-3"
          />
        </label>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="font-medium">Sender ID (จดทะเบียนแล้ว)</span>
            <input
              value={form.smsSenderId}
              onChange={setField("smsSenderId")}
              placeholder="SHOPNAME"
              className="mt-1 w-full rounded-xl border border-slate-300 p-3"
            />
          </label>
          <label className="block">
            <span className="font-medium">API Key</span>
            <input
              value={form.smsApiKey}
              onChange={setField("smsApiKey")}
              placeholder={masked.smsApiKeyMasked || "ยังไม่ได้ตั้ง"}
              className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono"
            />
          </label>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="font-medium">API Secret</span>
            <input
              type="password"
              value={form.smsApiSecret}
              onChange={setField("smsApiSecret")}
              placeholder={masked.hasSmsApiSecret ? "ตั้งค่าแล้ว — กรอกเพื่อเปลี่ยน" : "ยังไม่ได้ตั้ง"}
              className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium">Webhook Secret</span>
            <input
              type="password"
              value={form.smsWebhookSecret}
              onChange={setField("smsWebhookSecret")}
              placeholder={masked.hasSmsWebhookSecret ? "ตั้งค่าแล้ว — กรอกเพื่อเปลี่ยน" : "ยังไม่ได้ตั้ง"}
              className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono"
            />
          </label>
        </div>
      </div>

      <div className="rounded-xl bg-white p-4 shadow-sm">
        <p className="font-semibold">LINE OA ของร้าน (เปิดใช้ LINE Official Notification แล้ว)</p>
        <p className="mt-1 text-xs text-slate-500">
          Channel token/secret จาก LINE Developers console ของ OA ร้านนี้ —
          ตั้ง webhook ของ OA เป็น .../webhook/line?clientId=&lt;client ของร้าน&gt;
        </p>
        <label className="mt-3 block">
          <span className="font-medium">Channel Access Token</span>
          <input
            type="password"
            value={form.lineChannelToken}
            onChange={setField("lineChannelToken")}
            placeholder={masked.lineTokenMasked || "ยังไม่ได้ตั้ง"}
            className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono"
          />
        </label>
        <label className="mt-2 block">
          <span className="font-medium">Channel Secret</span>
          <input
            type="password"
            value={form.lineChannelSecret}
            onChange={setField("lineChannelSecret")}
            placeholder={masked.hasLineChannelSecret ? "ตั้งค่าแล้ว — กรอกเพื่อเปลี่ยน" : "ยังไม่ได้ตั้ง"}
            className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono"
          />
        </label>
      </div>

      <button
        onClick={save}
        disabled={saving}
        className="w-full rounded-xl bg-red-600 p-3 font-bold text-white disabled:opacity-40"
      >
        {saving ? "กำลังบันทึก…" : "บันทึกการตั้งค่า SMS & LINE"}
      </button>
    </div>
  );
}
