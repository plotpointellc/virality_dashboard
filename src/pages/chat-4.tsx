import React, { useMemo, useState } from "react";
import "../index.css";

/** ---------------- Types ---------------- */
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

type StoryResult = {
  story_index: number;
  success: boolean;
  message?: string;

  // These match your response
  viralities?: Array<Record<string, ViralityPayload>>;
  strategy_note?: string;
  title_details?: string;
};

type BatchResponse = {
  success: boolean;
  message?: string;
  total_processed?: number;
  total_successful?: number;
  results?: StoryResult[];
  errors?: any[];
};

/** ---------------- Helpers ---------------- */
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

type TitleRow = { title: string; payload?: ViralityPayload; score?: number };

function normalizeViralities(viralities?: Array<Record<string, ViralityPayload>>): TitleRow[] {
  if (!Array.isArray(viralities)) return [];
  const rows: TitleRow[] = [];

  for (const obj of viralities) {
    if (!obj || typeof obj !== "object") continue;
    for (const [title, payload] of Object.entries(obj)) {
      rows.push({
        title,
        payload,
        score: typeof payload?.prob_viral === "number" ? payload.prob_viral : undefined,
      });
    }
  }

  rows.sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  return rows;
}

/** ---------------- Markdown-table renderer (your same approach) ---------------- */
function parseMarkdownTable(
  text: string
): { before: string; tables: Array<{ headers: string[]; rows: string[][] }>; after: string } | null {
  const tableRegex = /\|(.+)\|\n\|[-:\s|]+\|\n((?:\|.+\|\n?)+)/g;
  const matches = [...text.matchAll(tableRegex)];
  if (matches.length === 0) return null;

  const tables: Array<{ headers: string[]; rows: string[][] }> = [];
  let lastIndex = 0;
  let before = "";
  let after = "";

  matches.forEach((match, idx) => {
    if (idx === 0) before = text.substring(0, match.index);

    const headers = match[1].split("|").map((h) => h.trim()).filter(Boolean);
    const bodyLines = match[2].trim().split("\n");
    const rows = bodyLines.map((line) => line.split("|").map((c) => c.trim()).filter(Boolean));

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
      {parsed.before && <div style={{ marginBottom: 16 }}>{parsed.before}</div>}

      {parsed.tables.map((table, i) => (
        <table key={i} className="insights-table">
          <thead>
            <tr>
              {table.headers.map((h, idx) => (
                <th key={idx}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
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

      {parsed.after && <div style={{ marginTop: 16 }}>{parsed.after}</div>}
    </div>
  );
}

/** ---------------- Main Page ---------------- */
const MAX_STORIES = 5;

export default function BatchTitleGeneratorPage() {
  const [stories, setStories] = useState<string[]>([""]);
  const [useMultithreading, setUseMultithreading] = useState(true);
  const [maxWorkers, setMaxWorkers] = useState<number>(3);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resp, setResp] = useState<BatchResponse | null>(null);

  // Per-story selected title
  const [selectedTitleByStory, setSelectedTitleByStory] = useState<Record<number, string | null>>({});

  const API_URL =
    `${import.meta.env.VITE_FRONTEND_WRITER_URL}generate_batch_story_titles` ||
    "http://localhost:8000/api/virality/generate_batch_story_titles";

  const canAdd = stories.length < MAX_STORIES;

  function addStory() {
    if (!canAdd) return;
    setStories((prev) => [...prev, ""]);
  }

  function removeStory(idx: number) {
    setStories((prev) => prev.filter((_, i) => i !== idx));
    setSelectedTitleByStory((prev) => {
      const copy = { ...prev };
      delete copy[idx];
      return copy;
    });
  }

  function updateStory(idx: number, value: string) {
    setStories((prev) => prev.map((s, i) => (i === idx ? value : s)));
  }

  function clampWorkers(v: number) {
    if (!Number.isFinite(v)) return 1;
    return Math.max(1, Math.min(8, Math.floor(v)));
  }

  function copyText(text: string) {
    if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
  }

  async function onSubmit() {
    setErr(null);
    setResp(null);
    setSelectedTitleByStory({});

    const trimmed = stories.map((s) => s.trim()).filter(Boolean);
    if (trimmed.length === 0) {
      setErr("Add at least one story before submitting.");
      return;
    }
    if (trimmed.length > MAX_STORIES) {
      setErr(`Max ${MAX_STORIES} stories per request.`);
      return;
    }

    setLoading(true);
    try {
      const payload = {
        stories: trimmed,
        use_multithreading: useMultithreading,
        max_workers: clampWorkers(maxWorkers),
      };

      const r = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await r.json()) as BatchResponse;

      if (!r.ok || json?.success === false) {
        throw new Error(json?.message || `Request failed (${r.status})`);
      }

      setResp(json);

      // Auto-select top title for each successful story result
      const init: Record<number, string | null> = {};
      (json.results || []).forEach((res) => {
        const rows = normalizeViralities(res.viralities);
        init[res.story_index] = rows[0]?.title ?? null;
      });
      setSelectedTitleByStory(init);
    } catch (e: any) {
      setErr(e?.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page-wrap" >
      <div className="header">
        <h1 className="title">Batch Title Generator</h1>
        <p className="subtitle">
          Submit up to {MAX_STORIES} stories at once. Results are grouped per story and scroll independently.
        </p>
      </div>

      {/* Input */}
      <div className="card">
        <div className="controls-row" style={{ alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <button className="btn" onClick={onSubmit} disabled={loading}>
            {loading ? "Processing" : "Generate Titles (Batch)"}
          </button>

          <button className="btn btn-secondary" onClick={addStory} disabled={loading || !canAdd}>
            + Add story ({stories.length}/{MAX_STORIES})
          </button>

          <label className="toggle" style={{ marginLeft: "auto" }}>
            <input
              type="checkbox"
              checked={useMultithreading}
              onChange={(e) => setUseMultithreading(e.target.checked)}
              disabled={loading}
            />
            <span className="toggle-label">Use multithreading</span>
          </label>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="muted small">max_workers</span>
            <input
              className="input"
              type="number"
              min={1}
              max={8}
              value={maxWorkers}
              onChange={(e) => setMaxWorkers(clampWorkers(Number(e.target.value)))}
              disabled={loading || !useMultithreading}
              style={{ width: 90 }}
            />
          </div>
        </div>

        {stories.map((story, idx) => (
          <div key={idx} style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <label className="field-label" style={{ marginBottom: 6 }}>
                Story #{idx + 1}
              </label>

              {stories.length > 1 && (
                <button
                  className="btn btn-secondary"
                  onClick={() => removeStory(idx)}
                  disabled={loading}
                  type="button"
                >
                  Remove
                </button>
              )}
            </div>

            <textarea
              className="textarea"
              value={story}
              onChange={(e) => updateStory(idx, e.target.value)}
              placeholder="Paste story text..."
              rows={8}
              disabled={loading}
            />
          </div>
        ))}

        {err && <div className="alert alert-error">⚠️ {err}</div>}
      </div>

      {/* Batch Summary */}
      {resp && (
        <div className="card">
          <div className="label-row" style={{ justifyContent: "space-between" }}>
            <span className="muted small">{resp.message || "Batch complete"}</span>
            <span className="muted small">
              processed: {resp.total_processed ?? "—"} | successful: {resp.total_successful ?? "—"}
            </span>
          </div>
        </div>
      )}

      {/* Results: dynamic + scrollable */}
      {resp?.results && resp.results.length > 0 && (
        <div
          className="results"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))",
            gap: 16,
          }}
        >
          {resp.results.map((r) => {
            const titleRows = normalizeViralities(r.viralities);
            const selected = selectedTitleByStory[r.story_index] ?? null;
            const selectedRow = selected ? titleRows.find((x) => x.title === selected) ?? null : null;

            const payload = selectedRow?.payload;
            const signals = safeSignals(payload);
            const leftList = signals.top_push_viral ?? [];
            const rightList = signals.top_push_nonviral ?? [];

            const predLabel = (payload?.pred_label ?? "").toString();
            const viral = isViralLabel(predLabel);
            const badgeClass = viral ? "badge badge-viral" : "badge badge-nonviral";

            return (
              <div
                key={`res-${r.story_index}`}
                className="card"
                style={{
                  maxHeight: "78vh",
                  overflow: "auto",
                  paddingBottom: 18,
                }}
              >
                {/* Header */}
                <div className="label-row" style={{ justifyContent: "space-between", gap: 12 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span className="badge">{`Story ${r.story_index + 1}`}</span>
                      <span className={r.success ? "badge badge-viral" : "badge badge-nonviral"}>
                        {r.success ? "✅ OK" : "⚠️ ERROR"}
                      </span>
                    </div>
                    <span className="muted small">{r.message || "—"}</span>
                  </div>

                  {(r.title_details || r.strategy_note) && (
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => copyText([r.title_details, r.strategy_note].filter(Boolean).join("\n\n"))}
                    >
                      📋 Copy result
                    </button>
                  )}
                </div>

                {/* If backend returned an error message in title_details */}
                {!r.success && r.title_details && (
                  <div className="alert alert-error" style={{ marginTop: 12 }}>
                    ⚠️ {r.title_details}
                  </div>
                )}

                {/* Strategy */}
                {r.strategy_note && r.strategy_note.trim() !== "" && (
                  <div style={{ marginTop: 14 }}>
                    <div className="rewrite-header">
                      <div className="rewrite-title">🧠 Strategy Note</div>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => copyText(r.strategy_note || "")}
                      >
                        📋 Copy
                      </button>
                    </div>
                    <div className="rewrite-box">{r.strategy_note}</div>
                  </div>
                )}

                {/* Title details (markdown table) */}
                {r.title_details && r.title_details.trim() !== "" && (
                  <div style={{ marginTop: 14 }}>
                    <div className="rewrite-header">
                      <div className="rewrite-title">📄 Title Details</div>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => copyText(r.title_details || "")}
                      >
                        📋 Copy
                      </button>
                    </div>
                    {renderMarkdownWithTables(r.title_details)}
                  </div>
                )}

                {/* Titles list */}
                <div style={{ marginTop: 14 }}>
                  <h2 className="section-title">🏷️ Titles</h2>

                  {titleRows.length === 0 ? (
                    <div className="muted small">No titles returned for this story.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {titleRows.slice(0, 10).map((row, idx) => {
                        const active = row.title === selected;
                        const lbl = (row.payload?.pred_label ?? "").toString();
                        const v = isViralLabel(lbl);
                        const cls = v ? "badge badge-viral" : "badge badge-nonviral";

                        return (
                          <button
                            key={`${r.story_index}-${idx}`}
                            className="btn btn-secondary"
                            type="button"
                            onClick={() =>
                              setSelectedTitleByStory((prev) => ({
                                ...prev,
                                [r.story_index]: row.title,
                              }))
                            }
                            style={{
                              textAlign: "left",
                              whiteSpace: "normal",
                              lineHeight: 1.25,
                              padding: 12,
                              border: active ? "1px solid rgba(255,255,255,0.25)" : undefined,
                              boxShadow: active ? "0 0 0 2px rgba(255,255,255,0.06)" : undefined,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                              <span className={cls}>{lbl || "—"}</span>
                              <span className="muted small">score: {fmt(row.score, 3)}</span>
                            </div>
                            <div style={{ marginTop: 8 }}>{row.title}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Selected title deep dive */}
                {selectedRow && (
                  <div style={{ marginTop: 16 }}>
                    <h2 className="section-title">🔍 Selected Title Analysis</h2>

                    <div className="label-row" style={{ alignItems: "center", gap: 10 }}>
                      <span className={badgeClass}>{viral ? "✅ VIRAL" : "⚠️ NON-VIRAL"}</span>
                      <span className="muted small">{selectedRow.title}</span>
                    </div>

                    <div className="summary-row" style={{ marginTop: 12 }}>
                      <div className="summary-left">
                        <div className="metrics">
                          <div className="metric">
                            <div className="metric-name">Virality Score</div>
                            <div className="metric-val" style={{ color: viral ? "#22c55e" : "#ef4444" }}>
                              {fmt(payload?.prob_viral, 4)}
                            </div>
                          </div>
                          <div className="metric">
                            <div className="metric-name">Ensemble p</div>
                            <div className="metric-val">{fmt(payload?.debug_probs?.p_ensemble, 4)}</div>
                          </div>
                        </div>
                      </div>

                      <div className="summary-right">
                        <div className="debug">
                          <div className="debug-title">Debug Probabilities</div>
                          <div className="debug-grid">
                            <div className="debug-item">
                              <span className="muted">p_bal</span>
                              <span>{fmt(payload?.debug_probs?.p_bal, 6)}</span>
                            </div>
                            <div className="debug-item">
                              <span className="muted">p_imbal</span>
                              <span>{fmt(payload?.debug_probs?.p_imbal, 6)}</span>
                            </div>
                            <div className="debug-item">
                              <span className="muted">alpha</span>
                              <span>{fmt(payload?.debug_probs?.alpha, 3)}</span>
                            </div>
                            <div className="debug-item">
                              <span className="muted">beta</span>
                              <span>{fmt(payload?.debug_probs?.beta, 3)}</span>
                            </div>
                            <div className="debug-item">
                              <span className="muted">threshold</span>
                              <span>{fmt(payload?.debug_probs?.threshold, 3)}</span>
                            </div>
                            <div className="debug-item">
                              <span className="muted">explain</span>
                              <span>{payload?.debug_probs?.explain_method ?? "—"}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Signals */}
                    <div style={{ marginTop: 14 }}>
                      <h2 className="section-title">📊 Signals</h2>

                      <div className="signals-grid">
                        <div className="signals-col">
                          <div className="signals-head signals-viral">⬆️ Viral Indicators</div>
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
                          <div className="signals-head signals-nonviral">⬇️ Non-Viral Indicators</div>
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
