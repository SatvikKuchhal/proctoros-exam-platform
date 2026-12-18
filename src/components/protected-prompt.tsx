"use client";

import React, { useEffect, useRef } from "react";
import katex from "katex";

function renderMathText(raw: string): string {
  const escaped = raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Replace display math $$...$$ first, then inline math $...$
  return escaped
    .replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex) => {
      try {
        return katex.renderToString(tex.trim(), { displayMode: true, throwOnError: false });
      } catch {
        return tex;
      }
    })
    .replace(/\$([^$\n]+?)\$/g, (_m, tex) => {
      try {
        return katex.renderToString(tex.trim(), { displayMode: false, throwOnError: false });
      } catch {
        return tex;
      }
    });
}

/**
 * Renders exam question text (with LaTeX math via KaTeX and optional diagram)
 * inside a closed Shadow DOM so external browser extensions cannot trivially
 * scrape `document.body.innerText` or `querySelector`.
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

    const katexLink = document.createElement("link");
    katexLink.rel = "stylesheet";
    katexLink.href = "https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css";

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
    p.innerHTML = renderMathText(text);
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

    shadow.appendChild(katexLink);
    shadow.appendChild(style);
    shadow.appendChild(wrap);
  }, [text, imageUrl]);

  return <div ref={hostRef} aria-label="Examination Question" />;
}
