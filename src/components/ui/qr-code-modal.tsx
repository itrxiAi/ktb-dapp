"use client";

import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from "next-intl";

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  publicKey?: string | null;
  userType?: string | null;
}

async function referralCodeFromAddress(address: string) {
  if (!address) return "";
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address.toLowerCase()));
  const first = Array.from(new Uint8Array(bytes).slice(0, 6));
  return btoa(String.fromCharCode(...first)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "").toUpperCase();
}

export function QRCodeModal({ isOpen, onClose, publicKey }: QRCodeModalProps) {
  const t = useTranslations("qr_code");
  const [code, setCode] = useState("");

  useEffect(() => {
    if (publicKey) referralCodeFromAddress(publicKey).then(setCode).catch(() => setCode(""));
  }, [publicKey]);

  const inviteUrl = useMemo(() => {
    if (!code || typeof window === "undefined") return "";
    return `${window.location.origin}?ref=${code}`;
  }, [code]);

  if (!isOpen) return null;

  async function copy(value: string) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl border border-blue-900 bg-gray-950 p-6 text-center text-white" onClick={(event) => event.stopPropagation()}>
        <h2 className="text-xl font-bold">{t("invite_friends")}</h2>
        <div className="mx-auto mt-5 w-fit rounded-xl bg-white p-4">
          {inviteUrl ? <QRCodeSVG value={inviteUrl} size={190} /> : <div className="flex h-[190px] w-[190px] items-center justify-center text-black">...</div>}
        </div>
        <div className="mt-5 rounded-xl bg-black p-4">
          <div className="text-xs text-gray-400">{t("invite_code")}</div>
          <button onClick={() => copy(code)} className="mt-1 text-2xl font-bold text-blue-300">{code || "--"}</button>
          <div className="mt-3 break-all text-xs text-gray-500">{inviteUrl}</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button onClick={() => copy(inviteUrl)} className="rounded-lg bg-blue-600 py-2 font-semibold">{t("copy_link")}</button>
          <button onClick={onClose} className="rounded-lg bg-gray-800 py-2 font-semibold">{t("got_it")}</button>
        </div>
      </div>
    </div>
  );
}
