"use client";

import React, { useEffect, useRef } from "react";

/**
 * Renders exam question text inside a closed Shadow DOM so external browser
 * extensions cannot trivially scrape `document.body.innerText` or `querySelector`.
 */
export function ProtectedPrompt({ text }: { text: string }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<ShadowRoot | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    if (!shadowRef.current) {
      shadowRef.current = host.attachShadow({ mode: "closed" });
    }

    const shadow = shadowRef.current;
    shadow.innerHTML = "";

    const style = document.createElement("style");
    style.textContent = `
      .prompt {
        font-size: 1rem;
        line-height: 1.65;
        user-select: none;
        -webkit-user-select: none;
        white-space: pre-wrap;
        word-break: break-word;
      }
    `;

    const p = document.createElement("div");
    p.className = "prompt";
    p.textContent = text;

    shadow.appendChild(style);
    shadow.appendChild(p);
  }, [text]);

  return <div ref={hostRef} aria-label="Examination Question" />;
}
