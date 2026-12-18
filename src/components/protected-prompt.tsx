"use client";

import React, { useEffect, useRef } from "react";

/**
 * Renders exam question text (and optional diagram) inside a closed Shadow DOM
 * so external browser extensions cannot trivially scrape `document.body.innerText`
 * or `querySelector`.
 */
export function ProtectedPrompt({
  text,
  imageUrl,
}: {
  text: string;
  imageUrl?: string | null;
}) {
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
      .wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .prompt {
        font-size: 1rem;
        line-height: 1.65;
        user-select: none;
        -webkit-user-select: none;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .diagram {
        max-width: 100%;
        max-height: 360px;
        width: auto;
        object-fit: contain;
        border-radius: 8px;
        border: 1px solid rgba(128, 128, 128, 0.25);
        background: #ffffff;
        padding: 6px;
        pointer-events: none;
        user-select: none;
      }
    `;

    const wrap = document.createElement("div");
    wrap.className = "wrap";

    const p = document.createElement("div");
    p.className = "prompt";
    p.textContent = text;
    wrap.appendChild(p);

    if (imageUrl) {
      const img = document.createElement("img");
      img.className = "diagram";
      img.src = imageUrl;
      img.alt = "Question Diagram";
      img.draggable = false;
      img.onerror = () => {
        img.style.display = "none";
      };
      wrap.appendChild(img);
    }

    shadow.appendChild(style);
    shadow.appendChild(wrap);
  }, [text, imageUrl]);

  return <div ref={hostRef} aria-label="Examination Question" />;
}
