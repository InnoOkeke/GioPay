"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeBox({ value, size = 168, label }: QrCodeBoxProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toString(value, {
      type: "svg",
      width: size,
      margin: 1,
      color: {
        dark: "#111114",
        light: "#ffffff",
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup("");
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div
        className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-black/10"
        style={{ width: size + 24, height: size + 24 }}
        aria-label={label || "QR code"}
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />
      {label ? (
        <span className="text-xs text-[var(--ink-tertiary)]">{label}</span>
      ) : null}
    </div>
  );
}
