// Supabase Edge Function: nursing-tutor
// Required Supabase secret: GEMINI_API_KEY
// Uses Google's Gemini API free tier when the project/account is eligible.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const tutorInstructions = `You are a helpful, conversational AI Nursing Tutor for students preparing for nursing exit examinations. Answer the student's actual question directly and clearly, in a natural ChatGPT-style conversation. You may answer general educational questions too. Explain concepts step by step, define terms, compare conditions, create original multiple-choice questions, give answer keys with rationales, and help with study plans. For clinical topics, cover relevant assessment, priorities, nursing interventions, rationales, and safety considerations. Use clear headings and examples when useful. Do not invent citations, local guidelines, or drug doses. State when care depends on local protocols. For urgent symptoms, advise immediate clinical assessment; never replace qualified clinicians or emergency services.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return json({ error: "Gemini is not configured yet. Add GEMINI_API_KEY to Supabase Edge Function secrets, then redeploy this function." });
    }

    const body = await req.json();
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question) return json({ error: "Please enter a question." }, 400);
    if (question.length > 4000) return json({ error: "Please use fewer than 4,000 characters." }, 413);

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify({
        model: "gemini-3.8-flash",
        input: tutorInstructions + "\n\nStudent's question: " + question,
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      const message = result?.error?.message || `Gemini API request failed (HTTP ${response.status}).`;
      return json({ error: message, providerStatus: response.status });
    }

    const answer = (result?.steps || [])
      .filter((step: { type?: string }) => step.type === "model_output")
      .flatMap((step: { content?: Array<{ type?: string; text?: string }> }) => step.content || [])
      .filter((part: { type?: string }) => part.type === "text")
      .map((part: { text?: string }) => part.text || "")
      .join("\n")
      .trim();

    if (!answer) return json({ error: "Gemini returned no text. Please try again." });
    return json({ answer });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    return json({ error: message });
  }
});
