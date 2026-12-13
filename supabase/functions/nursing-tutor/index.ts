// Supabase Edge Function: nursing-tutor
// Required Supabase secret: GEMINI_API_KEY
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

const tutorInstructions = `You are a friendly AI tutor for nursing exit-exam students. Answer directly and clearly. Explain nursing concepts step by step when needed. For clinical questions, include key assessment findings, priority nursing actions, rationales, and safety points. For MCQs, identify the correct answer and explain why. You may also answer general educational questions. Keep answers focused and avoid unnecessary introductions. Never invent citations, local guidelines, or drug doses. Mention when care depends on local protocols. For emergencies, advise immediate clinical assessment.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) return json({ error: "GEMINI_API_KEY is missing from Supabase Edge Function secrets." }, 500);

    const body = await req.json();
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question) return json({ error: "Please enter a question." }, 400);
    if (question.length > 4000) return json({ error: "Please use fewer than 4,000 characters." }, 413);

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: tutorInstructions }] },
        contents: [{ role: "user", parts: [{ text: question }] }],
        generationConfig: {
          candidateCount: 1,
          maxOutputTokens: 1000,
          temperature: 0.4,
        },
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      const message = result?.error?.message || `Gemini API request failed (HTTP ${response.status}).`;
      return json({ error: message, providerStatus: response.status }, response.status);
    }

    const answer = (result?.candidates?.[0]?.content?.parts || [])
      .map((part: { text?: string }) => part.text || "")
      .join("\n")
      .trim();

    if (!answer) return json({ error: "Gemini returned no text. Please try again." }, 502);
    return json({ answer });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    return json({ error: message }, 500);
  }
});
