// Supabase Edge Function: nursing-tutor
// Required Supabase secret: OPENAI_API_KEY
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return json({ error: "OPENAI_API_KEY is missing from Supabase Edge Function secrets." });

    const body = await req.json();
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question) return json({ error: "Please enter a nursing question." }, 400);
    if (question.length > 4000) return json({ error: "Please use fewer than 4,000 characters." }, 413);

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        messages: [
          {
            role: "system",
            content: "You are a helpful, conversational AI Nursing Tutor for students preparing for nursing exit examinations. Answer the student's actual question directly and clearly, like a knowledgeable ChatGPT tutor. You can explain nursing and general educational topics, define terms, teach step by step, compare conditions, create original MCQs, provide answer keys and rationales, and help with study plans. For clinical topics, explain relevant assessment, priorities, nursing interventions, rationales, and safety considerations. Use headings and examples when useful. Do not invent citations, local guidelines, or drug doses. Explain that urgent symptoms require immediate clinical assessment and that patient-specific care must follow qualified clinicians and local protocols.",
          },
          { role: "user", content: question },
        ],
        max_completion_tokens: 1200,
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      const message = result?.error?.message || `OpenAI request failed (HTTP ${response.status}).`;
      return json({ error: message, upstreamStatus: response.status });
    }

    const raw = result?.choices?.[0]?.message?.content;
    const answer = typeof raw === "string"
      ? raw.trim()
      : Array.isArray(raw)
        ? raw.map((part: { text?: string }) => part?.text || "").join("\n").trim()
        : "";

    if (!answer) {
      return json({ error: "The AI service returned no text. Please try again." });
    }
    return json({ answer });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    return json({ error: message });
  }
});
