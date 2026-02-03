import React, { useMemo, useState } from "react";
import "../index.css";

/** ---------- Types ---------- **/
type SignalItem = { ngram: string; contrib: number };

type ViralitySignals = {
  top_push_viral?: SignalItem[];
  top_push_nonviral?: SignalItem[];
};

type DebugProbs = {
  p_bal?: number;
  p_imbal?: number;
  p_ensemble?: number;
  alpha?: number;
  beta?: number;
  threshold?: number;
  explain_method?: string;
  occlusion_candidates?: number;
};

type ViralityPayload = {
  prob_viral?: number;
  pred_label?: string;
  debug_probs?: DebugProbs;
  signals?: ViralitySignals;
};

type TitleRow = {
  title: string;
  score?: number; // derived from virality payload prob_viral if present
  payload?: ViralityPayload;
};

type TitlesApiResponse = {
  success: boolean;
  message?: string;
  title_details?: string;
  strategy_note?: string;
  viralities?: Array<Record<string, ViralityPayload>>; // [{ "<title>": {...} }, ...]
};

/** ---------- Helpers ---------- **/
function fmt(n?: number, digits = 4) {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return n.toFixed(digits);
}

function isViralLabel(label?: string) {
  if (!label) return false;
  const x = label.trim().toLowerCase();
  return x === "viral" || (x.includes("viral") && !x.includes("non"));
}

function safeSignals(payload: any): ViralitySignals {
  const s = payload?.signals ?? {};
  return {
    top_push_viral: Array.isArray(s.top_push_viral) ? s.top_push_viral : [],
    top_push_nonviral: Array.isArray(s.top_push_nonviral) ? s.top_push_nonviral : [],
  };
}

function normalizeViralities(viralities?: Array<Record<string, ViralityPayload>>): TitleRow[] {
  if (!Array.isArray(viralities)) return [];
  const rows: TitleRow[] = [];

  for (const obj of viralities) {
    if (!obj || typeof obj !== "object") continue;
    const entries = Object.entries(obj);
    for (const [title, payload] of entries) {
      rows.push({
        title,
        payload,
        score: typeof payload?.prob_viral === "number" ? payload.prob_viral : undefined,
      });
    }
  }

  // Sort by score desc if present
  rows.sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  return rows;
}

/** ---------- Markdown-table renderer (same approach as your current page) ---------- **/
function parseMarkdownTable(text: string): {
  before: string;
  tables: Array<{ headers: string[]; rows: string[][] }>;
  after: string;
} | null {
  const tableRegex = /\|(.+)\|\n\|[-:\s|]+\|\n((?:\|.+\|\n?)+)/g;
  const matches = [...text.matchAll(tableRegex)];

  if (matches.length === 0) return null;

  const tables: Array<{ headers: string[]; rows: string[][] }> = [];
  let lastIndex = 0;
  let before = "";
  let after = "";

  matches.forEach((match, idx) => {
    if (idx === 0) {
      before = text.substring(0, match.index);
    }

    const headerLine = match[1];
    const headers = headerLine.split("|").map((h) => h.trim()).filter(Boolean);

    const bodyLines = match[2].trim().split("\n");
    const rows = bodyLines.map((line) =>
      line.split("|").map((cell) => cell.trim()).filter(Boolean)
    );

    tables.push({ headers, rows });
    lastIndex = (match.index || 0) + match[0].length;
  });

  after = text.substring(lastIndex);
  return { before, tables, after };
}

function renderMarkdownWithTables(content: string) {
  const parsed = parseMarkdownTable(content);

  if (!parsed) {
    return <div className="rewrite-box">{content}</div>;
  }

  return (
    <div className="rewrite-box">
      {parsed.before && <div style={{ marginBottom: "16px" }}>{parsed.before}</div>}

      {parsed.tables.map((table, tableIdx) => (
        <table key={tableIdx} className="insights-table">
          <thead>
            <tr>
              {table.headers.map((header, idx) => (
                <th key={idx}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIdx) => (
              <tr key={rowIdx}>
                {row.map((cell, cellIdx) => (
                  <td
                    key={cellIdx}
                    dangerouslySetInnerHTML={{
                      __html: cell.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"),
                    }}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}

      {parsed.after && <div style={{ marginTop: "16px" }}>{parsed.after}</div>}
    </div>
  );
}

/** ---------- Page ---------- **/
export default function TitleGeneratorPage() {
  const [scriptText, setScriptText] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [resp, setResp] = useState<TitlesApiResponse | null>(null);
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);

  const [copiedDetails, setCopiedDetails] = useState(false);
  const [copiedStrategy, setCopiedStrategy] = useState(false);

  // Adjust this path to your new endpoint route
  const API_URL =
    `${import.meta.env.VITE_FRONTEND_WRITER_URL}generate_story_title` ||
    "http://localhost:8000/api/virality/generate_story_titles";

  const titleRows = useMemo(() => normalizeViralities(resp?.viralities), [resp?.viralities]);

  const selectedRow = useMemo(() => {
    if (!selectedTitle) return null;
    return titleRows.find((r) => r.title === selectedTitle) ?? null;
  }, [selectedTitle, titleRows]);

  const selectedPayload = selectedRow?.payload;
  const selectedSignals = useMemo(() => safeSignals(selectedPayload), [selectedPayload]);
  const selectedPredLabel = (selectedPayload?.pred_label ?? "").toString();
  const selectedIsViral = isViralLabel(selectedPredLabel);

  function copyText(text: string, which: "details" | "strategy") {
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        if (which === "details") {
          setCopiedDetails(true);
          setTimeout(() => setCopiedDetails(false), 2000);
        } else {
          setCopiedStrategy(true);
          setTimeout(() => setCopiedStrategy(false), 2000);
        }
      })
      .catch(() => {});
  }

  async function onSubmit() {
    setErr(null);
    setResp(null);
    setSelectedTitle(null);
    setCopiedDetails(false);
    setCopiedStrategy(false);

    if (!scriptText.trim()) {
      setErr("Please paste a story (script_text) before submitting.");
      return;
    }

    setLoading(true);
    try {
      const payload = { script_text: scriptText };

      const r = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await r.json()) as TitlesApiResponse;

      if (!r.ok || json?.success === false) {
        const msg = json?.message || `Request failed (${r.status})`;
        throw new Error(msg);
      }

      setResp(json);

      // Auto-select the top title (highest score) if available
      const normalized = normalizeViralities(json?.viralities);
      if (normalized.length > 0) setSelectedTitle(normalized[0].title);
    } catch (e: any) {
      setErr(e?.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  const leftList = selectedSignals.top_push_viral ?? [];
  const rightList = selectedSignals.top_push_nonviral ?? [];

  return (
    <div className="page-wrap">
      <div className="header">
        <h1 className="title">Story Title Generator</h1>
        <p className="subtitle">
          Generate high-performing title candidates and inspect virality signals per title
        </p>
      </div>

      {/* Input */}
      <div className="card">
        <div className="controls-row">
          <button className="btn" onClick={onSubmit} disabled={loading}>
            {loading ? "Generating" : "Generate Titles"}
          </button>
        </div>

        <label className="field-label">Story Text</label>
        <textarea
          className="textarea"
          value={scriptText}
          onChange={(e) => setScriptText(e.target.value)}
          placeholder="Paste your story here..."
          rows={12}
          disabled={loading}
        />

        {err && <div className="alert alert-error">⚠️ {err}</div>}
      </div>

      {/* Results */}
      {resp && (
        <div className="results">
          <div className="results-container">
            {/* Sidebar: list of titles */}
            <div className="results-sidebar">
              <div className="card result-summary">
                <div className="label-row" style={{ justifyContent: "space-between" }}>
                  <div>
                    <span className="muted small">
                      {resp.message || "Titles generated"}
                    </span>
                  </div>
                  <div className="muted small">
                    {titleRows.length > 0 ? `${titleRows.length} titles` : "—"}
                  </div>
                </div>

                <div style={{ marginTop: 12 }}>
                  <div className="section-title" style={{ marginBottom: 10 }}>
                    🏷️ Title Candidates
                  </div>

                  {titleRows.length === 0 ? (
                    <div className="muted small">No titles returned.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {titleRows.slice(0, 10).map((row, idx) => {
                        const active = row.title === selectedTitle;
                        const label = (row.payload?.pred_label ?? "").toString();
                        const viral = isViralLabel(label);
                        const badgeClass = viral ? "badge badge-viral" : "badge badge-nonviral";

                        return (
                          <button
                            key={`${idx}-${row.title}`}
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setSelectedTitle(row.title)}
                            style={{
                              textAlign: "left",
                              whiteSpace: "normal",
                              lineHeight: 1.25,
                              border: active ? "1px solid rgba(255,255,255,0.25)" : undefined,
                              boxShadow: active ? "0 0 0 2px rgba(255,255,255,0.06)" : undefined,
                              padding: 12,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                              <span className={badgeClass} style={{ alignSelf: "flex-start" }}>
                                {viral ? "✅" : "⚠️"} {label || "—"}
                              </span>
                              <span className="muted small">
                                score: {fmt(row.score, 3)}
                              </span>
                            </div>
                            <div style={{ marginTop: 8 }}>{row.title}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Main: details for selected title + markdown outputs */}
            <div className="results-main">
              {/* Strategy note */}
              {resp.strategy_note && resp.strategy_note.trim() !== "" && (
                <div className="card">
                  <div className="rewrite-header">
                    <div className="rewrite-title">🧠 Strategy Note</div>
                    <button
                      className="btn btn-secondary"
                      onClick={() => copyText(resp.strategy_note || "", "strategy")}
                      type="button"
                    >
                      {copiedStrategy ? "✓ Copied!" : "📋 Copy Strategy"}
                    </button>
                  </div>
                  <div className="rewrite-box">{resp.strategy_note}</div>
                </div>
              )}

              {/* Title details (markdown + table) */}
              {resp.title_details && resp.title_details.trim() !== "" && (
                <div className="card">
                  <div className="rewrite-header">
                    <div className="rewrite-title">📄 Title Details</div>
                    <button
                      className="btn btn-secondary"
                      onClick={() => copyText(resp.title_details || "", "details")}
                      type="button"
                    >
                      {copiedDetails ? "✓ Copied!" : "📋 Copy Details"}
                    </button>
                  </div>
                  {renderMarkdownWithTables(resp.title_details)}
                </div>
              )}

              {/* Selected title deep-dive */}
              <div className="card">
                <h2 className="section-title">🔍 Selected Title Analysis</h2>

                {!selectedRow ? (
                  <div className="muted small">Select a title to view signals.</div>
                ) : (
                  <>
                    <div className="rewrite-box" style={{ marginBottom: 14 }}>
                      <div style={{ fontWeight: 700, marginBottom: 8 }}>
                        {selectedRow.title}
                      </div>

                      <div className="metrics" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                        <div className="metric">
                          <div className="metric-name">Virality Score</div>
                          <div
                            className="metric-val"
                            style={{ color: selectedIsViral ? "#22c55e" : "#ef4444" }}
                          >
                            {fmt(selectedPayload?.prob_viral, 4)}
                          </div>
                        </div>

                        <div className="metric">
                          <div className="metric-name">Prediction</div>
                          <div className="metric-val">{selectedPredLabel || "—"}</div>
                        </div>

                        <div className="metric">
                          <div className="metric-name">Ensemble p</div>
                          <div className="metric-val">
                            {fmt(selectedPayload?.debug_probs?.p_ensemble, 4)}
                          </div>
                        </div>
                      </div>

                      <div className="debug" style={{ marginTop: 14 }}>
                        <div className="debug-title">Debug Probabilities</div>
                        <div className="debug-grid">
                          <div className="debug-item">
                            <span className="muted">p_bal</span>
                            <span>{fmt(selectedPayload?.debug_probs?.p_bal, 6)}</span>
                          </div>
                          <div className="debug-item">
                            <span className="muted">p_imbal</span>
                            <span>{fmt(selectedPayload?.debug_probs?.p_imbal, 6)}</span>
                          </div>
                          <div className="debug-item">
                            <span className="muted">alpha</span>
                            <span>{fmt(selectedPayload?.debug_probs?.alpha, 3)}</span>
                          </div>
                          <div className="debug-item">
                            <span className="muted">beta</span>
                            <span>{fmt(selectedPayload?.debug_probs?.beta, 3)}</span>
                          </div>
                          <div className="debug-item">
                            <span className="muted">threshold</span>
                            <span>{fmt(selectedPayload?.debug_probs?.threshold, 3)}</span>
                          </div>
                          <div className="debug-item">
                            <span className="muted">explain</span>
                            <span>{selectedPayload?.debug_probs?.explain_method ?? "—"}</span>
                          </div>
                          <div className="debug-item">
                            <span className="muted">occl. candidates</span>
                            <span>
                              {typeof selectedPayload?.debug_probs?.occlusion_candidates === "number"
                                ? selectedPayload.debug_probs!.occlusion_candidates
                                : "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Signals */}
                    <div className="card" style={{ padding: 0, border: "none", boxShadow: "none" }}>
                      <h2 className="section-title">📊 Viral Signals</h2>

                      <div className="signals-grid">
                        <div className="signals-col">
                          <div className="signals-head signals-viral">⬆️ Top Viral Indicators</div>
                          {leftList.length === 0 ? (
                            <div className="muted small">No viral signals detected.</div>
                          ) : (
                            <ul className="signals-list">
                              {leftList.map((it, idx) => (
                                <li key={`v-${idx}`} className="signals-item">
                                  <span className="signals-ngram">"{it.ngram}"</span>
                                  <span className="signals-contrib" style={{ color: "#22c55e" }}>
                                    +{fmt(it.contrib, 6)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="signals-col">
                          <div className="signals-head signals-nonviral">⬇️ Top Non-Viral Indicators</div>
                          {rightList.length === 0 ? (
                            <div className="muted small">No non-viral signals detected.</div>
                          ) : (
                            <ul className="signals-list">
                              {rightList.map((it, idx) => (
                                <li key={`nv-${idx}`} className="signals-item">
                                  <span className="signals-ngram">"{it.ngram}"</span>
                                  <span className="signals-contrib" style={{ color: "#ef4444" }}>
                                    {fmt(it.contrib, 6)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
