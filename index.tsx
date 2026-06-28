import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { createWorker } from "tesseract.js";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BillShield — Analyse Your Bill" },
      { name: "description", content: "Decode bills, spot dodgy charges, and get a message to send back." },
      { property: "og:title", content: "BillShield" },
      { property: "og:description", content: "Decode bills, spot dodgy charges, and get a message to send back." },
    ],
  }),
  component: Submit,
});

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_KEY = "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";
const GROQ_MODEL = "llama-3.3-70b-versatile";
const SYSTEM_PROMPT = "You are BillShield. Analyse ONLY the bill provided. Return ONLY valid JSON with keys: decode (array of line, item, amount, plain), flags (array of line, item, type PROVABLE or WORTH_ASKING, reason), message (dispute message under 150 words). No markdown. Just JSON.";

function Submit() {
  const navigate = useNavigate();
  const [userName, setUserName] = useState("");
  const [billType, setBillType] = useState("Hospital");
  const [billText, setBillText] = useState("");
  const [humanLine, setHumanLine] = useState("");
  const [ocrRunning, setOcrRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | null) {
    if (!file) return;
    setError(null);
    setBillText("");
    setOcrRunning(true);
    try {
      const worker = await createWorker("eng");
      const { data } = await worker.recognize(file);
      await worker.terminate();
      setBillText(data.text.trim());
    } catch {
      setError("Couldn't read the image. Try another photo.");
    } finally {
      setOcrRunning(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!billText.trim()) {
      setError("Please upload a bill photo first.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(GROQ_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${GROQ_KEY}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: `BILL TEXT:\n${billText}\n\nWHAT PERSON SAYS:\n${humanLine}`,
            },
          ],
          response_format: { type: "json_object" },
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        console.error("Groq API error:", res.status, errText);
        throw new Error(`Groq ${res.status}: ${errText}`);
      }
      const json = await res.json();
      const content = json?.choices?.[0]?.message?.content ?? "";
      let data: unknown;
      try {
        const parsed = JSON.parse(content);
        data = typeof parsed === "string" ? JSON.parse(parsed) : parsed;
      } catch {
        data = { message: content };
      }
      sessionStorage.setItem("billshield:response", JSON.stringify({
        ...(data as Record<string, unknown>),
        user_name: userName,
        bill_type: billType,
      }));
      navigate({ to: "/results" });
    } catch (err) {
      console.error("Submit failed:", err);
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-white">
      <header className="bg-[#0b1733] text-white">
        <div className="mx-auto max-w-3xl px-4 py-5">
          <h1 className="text-2xl font-bold tracking-tight">BillShield</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-gray-900">Submit your bill</h2>
          <p className="mt-1 text-sm text-gray-600">Upload a photo and we'll decode it, flag dodgy charges, and draft a reply.</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-800">Your name</label>
              <input
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 outline-none focus:border-[#0b1733] focus:ring-2 focus:ring-[#0b1733]/20"
                placeholder="Jane Doe"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-800">Bill type</label>
              <select
                value={billType}
                onChange={(e) => setBillType(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900 outline-none focus:border-[#0b1733] focus:ring-2 focus:ring-[#0b1733]/20"
              >
                <option>Hospital</option>
                <option>Broadband</option>
                <option>Gym</option>
                <option>Cloud</option>
                <option>Other</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-800">Upload your bill photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-sm text-gray-900 file:mr-3 file:rounded-md file:border-0 file:bg-[#0b1733] file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-[#0b1733]/90"
              />
              {ocrRunning && (
                <p className="mt-2 flex items-center gap-2 text-sm text-gray-700">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-gray-300 border-t-[#0b1733]" />
                  Reading your bill...
                </p>
              )}
            </div>

            {billText && (
              <div>
                <label className="block text-sm font-medium text-gray-800">Extracted text (verify below)</label>
                <textarea
                  readOnly
                  value={billText}
                  rows={8}
                  className="mt-1 w-full rounded-md border border-gray-300 bg-gray-50 px-3 py-2 font-mono text-xs text-gray-900 outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-800">In one sentence, what felt wrong?</label>
              <textarea
                value={humanLine}
                onChange={(e) => setHumanLine(e.target.value)}
                rows={2}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 outline-none focus:border-[#0b1733] focus:ring-2 focus:ring-[#0b1733]/20"
                placeholder="e.g. The total jumped without explanation."
              />
            </div>

            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
            )}

            <button
              type="submit"
              disabled={loading || ocrRunning || !billText.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-green-600 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-green-700 disabled:opacity-70"
            >
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              )}
              {loading ? "Analysing..." : "Analyse My Bill"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
