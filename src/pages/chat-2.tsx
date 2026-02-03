import React, { useMemo, useState } from "react";

type ApiResponse = {
  success: boolean;
  message?: string;
  virality?:
    | string
    | { pred_label?: string; prob_viral?: number }
    | Record<string, any>;
};

function fmt(n?: number, digits = 4) {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return n.toFixed(digits);
}

function isViralLabel(label?: string) {
  if (!label) return false;
  const x = label.trim().toLowerCase();
  return x === "viral" || (x.includes("viral") && !x.includes("non"));
}

function toIntSafe(v: string): number | null {
  const n = Number(String(v).replace(/,/g, "").trim());
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function todayISO(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toDate(d: string) {
  return new Date(`${d}T00:00:00`);
}

function isAfter(a: string, b: string) {
  return toDate(a).getTime() > toDate(b).getTime();
}

function addDays(d: string, days: number) {
  const dt = toDate(d);
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export default function StoryViralityWithMetricsPage() {
  const [scriptText, setScriptText] = useState("");
  const [likeCount, setLikeCount] = useState("0");
  const [commentCount, setCommentCount] = useState("0");
  const [postedDate, setPostedDate] = useState("2025-11-14");
  const [currentDate, setCurrentDate] = useState("2025-11-15");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resp, setResp] = useState<ApiResponse | null>(null);

  const API_URL =
    `${import.meta.env.VITE_FRONTEND_WRITER_URL}predict_story_metrics_virality` ||
    "http://localhost:8000/api/virality/predict_story_metrics_virality";

  const viralityLabel = useMemo(() => {
    if (!resp?.virality) return "";
    if (typeof resp.virality === "string") return resp.virality;
    if (typeof resp.virality === "object" && (resp.virality as any)?.pred_label)
      return String((resp.virality as any).pred_label);
    return "";
  }, [resp]);

  const viral = isViralLabel(viralityLabel);

  const probViral = useMemo(() => {
    if (!resp?.virality || typeof resp.virality === "string") return undefined;
    const pv = (resp.virality as any)?.prob_viral;
    return typeof pv === "number" ? pv : undefined;
  }, [resp]);

  async function onSubmit() {
    setErr(null);
    setResp(null);

    if (!scriptText.trim()) {
      setErr("Please paste a story (script_text) before submitting.");
      return;
    }

    const lc = toIntSafe(likeCount);
    const cc = toIntSafe(commentCount);

    if (lc === null || cc === null) {
      setErr("Like count and comment count must be valid numbers.");
      return;
    }

    if (!postedDate || !currentDate) {
      setErr("Please provide posted_date and current_date (YYYY-MM-DD).");
      return;
    }

    if (!isAfter(currentDate, postedDate)) {
      setErr("Current date must be later than posted date.");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        script_text: scriptText,
        like_count: lc,
        comment_count: cc,
        posted_date: postedDate,
        current_date: currentDate,
      };

      const r = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await r.json()) as ApiResponse;

      if (!r.ok || json?.success === false) {
        const msg = json?.message || `Request failed (${r.status})`;
        throw new Error(msg);
      }

      setResp(json);
    } catch (e: any) {
      setErr(e?.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ 
      minHeight: "100vh", 
      background: "linear-gradient(to bottom, #f9fafb, #f3f4f6)",
      padding: "2rem 1rem"
    }}>
      <div style={{ maxWidth: "1400px", margin: "0 auto" }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <h1 style={{ 
            fontSize: "2rem", 
            fontWeight: "700", 
            color: "#111827",
            marginBottom: "0.5rem"
          }}>
            📊 Story Virality Predictor
          </h1>
          <p style={{ color: "#6b7280", fontSize: "0.95rem" }}>
            Predict virality using your story content and early performance signals
          </p>
        </div>

        {/* Main Layout - Inputs Left, Results Right */}
        <div style={{ 
          display: "grid", 
          gridTemplateColumns: "1fr 1fr",
          gap: "1.5rem",
          alignItems: "start"
        }}>
          {/* LEFT PANEL: INPUTS */}
          <div style={{
            background: "white",
            borderRadius: "12px",
            padding: "1.5rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
            border: "1px solid #e5e7eb"
          }}>
            <h2 style={{ 
              fontSize: "1.25rem", 
              fontWeight: "600", 
              marginBottom: "1.25rem",
              color: "#111827"
            }}>
              Input Details
            </h2>

            {/* Story Text */}
            <div style={{ marginBottom: "1.25rem" }}>
              <label style={{ 
                display: "block", 
                fontSize: "0.875rem", 
                fontWeight: "500",
                color: "#374151",
                marginBottom: "0.5rem"
              }}>
                Story / Script Text *
              </label>
              <textarea
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                placeholder="Paste your story content here..."
                rows={8}
                disabled={loading}
                style={{
                  width: "100%",
                  padding: "0.75rem",
                  border: "1px solid #d1d5db",
                  borderRadius: "8px",
                  fontSize: "0.875rem",
                  fontFamily: "inherit",
                  resize: "vertical",
                  minHeight: "120px"
                }}
              />
            </div>

            {/* Metrics Grid */}
            <div style={{ 
              display: "grid", 
              gridTemplateColumns: "1fr 1fr", 
              gap: "1rem",
              marginBottom: "1.25rem"
            }}>
              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: "0.875rem", 
                  fontWeight: "500",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Like Count *
                </label>
                <input
                  type="text"
                  value={likeCount}
                  onChange={(e) => setLikeCount(e.target.value)}
                  placeholder="e.g. 32576"
                  disabled={loading}
                  style={{
                    width: "100%",
                    padding: "0.625rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    fontSize: "0.875rem"
                  }}
                />
              </div>

              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: "0.875rem", 
                  fontWeight: "500",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Comment Count *
                </label>
                <input
                  type="text"
                  value={commentCount}
                  onChange={(e) => setCommentCount(e.target.value)}
                  placeholder="e.g. 500"
                  disabled={loading}
                  style={{
                    width: "100%",
                    padding: "0.625rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    fontSize: "0.875rem"
                  }}
                />
              </div>
            </div>

            {/* Dates Grid */}
            <div style={{ 
              display: "grid", 
              gridTemplateColumns: "1fr 1fr", 
              gap: "1rem",
              marginBottom: "1.25rem"
            }}>
              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: "0.875rem", 
                  fontWeight: "500",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Posted Date *
                </label>
                <input
                  type="date"
                  value={postedDate}
                  max={currentDate}
                  disabled={loading}
                  onChange={(e) => {
                    const newPosted = e.target.value;
                    setPostedDate(newPosted);
                    if (!isAfter(currentDate, newPosted)) {
                      setCurrentDate(addDays(newPosted, 1));
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "0.625rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    fontSize: "0.875rem"
                  }}
                />
              </div>

              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: "0.875rem", 
                  fontWeight: "500",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Current Date *
                </label>
                <input
                  type="date"
                  value={currentDate}
                  min={addDays(postedDate, 1)}
                  disabled={loading}
                  onChange={(e) => setCurrentDate(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.625rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    fontSize: "0.875rem"
                  }}
                />
              </div>
            </div>

            {/* Error Alert */}
            {err && (
              <div style={{
                padding: "0.75rem",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: "8px",
                color: "#991b1b",
                fontSize: "0.875rem",
                marginBottom: "1rem"
              }}>
                ⚠️ {err}
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: "flex", gap: "0.75rem" }}>
              <button
                onClick={onSubmit}
                disabled={loading}
                style={{
                  flex: 1,
                  padding: "0.75rem 1.5rem",
                  background: loading ? "#9ca3af" : "#3b82f6",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "0.9375rem",
                  fontWeight: "600",
                  cursor: loading ? "not-allowed" : "pointer",
                  transition: "all 0.2s"
                }}
              >
                {loading ? "Analyzing..." : "🚀 Predict Virality"}
              </button>

              <button
                onClick={() => {
                  const t = todayISO();
                  setCurrentDate(isAfter(t, postedDate) ? t : addDays(postedDate, 1));
                }}
                disabled={loading}
                style={{
                  padding: "0.75rem 1rem",
                  background: "white",
                  color: "#374151",
                  border: "1px solid #d1d5db",
                  borderRadius: "8px",
                  fontSize: "0.875rem",
                  fontWeight: "500",
                  cursor: loading ? "not-allowed" : "pointer",
                  whiteSpace: "nowrap"
                }}
              >
                📅 Use Today
              </button>
            </div>
          </div>

          {/* RIGHT PANEL: RESULTS */}
          <div style={{
            background: "white",
            borderRadius: "12px",
            padding: "1.5rem",
            boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
            border: "1px solid #e5e7eb",
            minHeight: "500px"
          }}>
            <h2 style={{ 
              fontSize: "1.25rem", 
              fontWeight: "600", 
              marginBottom: "1.25rem",
              color: "#111827"
            }}>
              Prediction Results
            </h2>

            {resp ? (
              <div>
                {/* Virality Badge */}
                <div style={{
                  padding: "1.5rem",
                  background: viral 
                    ? "linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)" 
                    : "linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)",
                  borderRadius: "12px",
                  marginBottom: "1.5rem",
                  border: viral ? "2px solid #10b981" : "2px solid #ef4444"
                }}>
                  <div style={{ 
                    display: "flex", 
                    alignItems: "center", 
                    justifyContent: "space-between",
                    marginBottom: "0.75rem"
                  }}>
                    <span style={{
                      display: "inline-block",
                      padding: "0.5rem 1rem",
                      background: viral ? "#10b981" : "#ef4444",
                      color: "white",
                      borderRadius: "9999px",
                      fontSize: "0.875rem",
                      fontWeight: "700"
                    }}>
                      {viral ? "✅ VIRAL" : "⚠️ NON-VIRAL"}
                    </span>
                    {resp?.message && (
                      <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>
                        {resp.message}
                      </span>
                    )}
                  </div>

                  <div style={{ 
                    display: "grid", 
                    gridTemplateColumns: "1fr 1fr", 
                    gap: "1rem",
                    marginTop: "1rem"
                  }}>
                    <div>
                      <div style={{ 
                        fontSize: "0.75rem", 
                        color: "#6b7280",
                        fontWeight: "500",
                        marginBottom: "0.25rem"
                      }}>
                        Prediction
                      </div>
                      <div style={{ 
                        fontSize: "1.25rem", 
                        fontWeight: "700",
                        color: "#111827"
                      }}>
                        {viralityLabel || "—"}
                      </div>
                    </div>

                    <div>
                      <div style={{ 
                        fontSize: "0.75rem", 
                        color: "#6b7280",
                        fontWeight: "500",
                        marginBottom: "0.25rem"
                      }}>
                        Probability
                      </div>
                      <div style={{ 
                        fontSize: "1.25rem", 
                        fontWeight: "700",
                        color: viral ? "#10b981" : "#ef4444"
                      }}>
                        {fmt(probViral, 4)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Payload Used */}
                <div style={{ marginBottom: "1.5rem" }}>
                  <h3 style={{ 
                    fontSize: "0.875rem", 
                    fontWeight: "600",
                    color: "#374151",
                    marginBottom: "0.5rem"
                  }}>
                    📋 Request Payload
                  </h3>
                  <pre style={{
                    padding: "1rem",
                    background: "#f9fafb",
                    border: "1px solid #e5e7eb",
                    borderRadius: "8px",
                    fontSize: "0.75rem",
                    overflow: "auto",
                    maxHeight: "150px"
                  }}>
                    {JSON.stringify(
                      {
                        script_text:
                          scriptText.slice(0, 160) +
                          (scriptText.length > 160 ? "…" : ""),
                        like_count: toIntSafe(likeCount),
                        comment_count: toIntSafe(commentCount),
                        posted_date: postedDate,
                        current_date: currentDate,
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>

                {/* Raw Response */}
                {typeof resp.virality === "object" && (
                  <div>
                    <h3 style={{ 
                      fontSize: "0.875rem", 
                      fontWeight: "600",
                      color: "#374151",
                      marginBottom: "0.5rem"
                    }}>
                      🧾 Full API Response
                    </h3>
                    <pre style={{
                      padding: "1rem",
                      background: "#f9fafb",
                      border: "1px solid #e5e7eb",
                      borderRadius: "8px",
                      fontSize: "0.75rem",
                      overflow: "auto",
                      maxHeight: "200px"
                    }}>
                      {JSON.stringify(resp, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ 
                textAlign: "center", 
                padding: "3rem 1rem",
                color: "#9ca3af"
              }}>
                <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>📊</div>
                <p style={{ fontSize: "0.875rem" }}>
                  Submit your story details to see virality predictions here
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Note */}
        <div style={{
          marginTop: "2rem",
          padding: "1rem",
          background: "#fffbeb",
          border: "1px solid #fde68a",
          borderRadius: "8px",
          fontSize: "0.8125rem",
          color: "#92400e"
        }}>
          <strong>Note:</strong> The API expects a <code>virality</code> response containing either a string label or an object with <code>pred_label</code> and <code>prob_viral</code> fields.
        </div>
      </div>
    </div>
  );
}