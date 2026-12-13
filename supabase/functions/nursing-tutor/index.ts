// Supabase Edge Function: nursing-tutor
// Required secret: OPENAI_API_KEY
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) throw new Error("The tutor service is not configured yet.");

    const body = await req.json();
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) {
      return new Response(JSON.stringify({ error: "Please enter a nursing question." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (question.length > 4000) {
      return new Response(JSON.stringify({ error: "Question is too long. Please use fewer than 4,000 characters." }), {
        status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions: "You are an educational AI tutor for nursing students preparing for a nursing exit examination. Explain concepts clearly in accessible language. Use structured headings and concise bullet points when helpful. For clinical questions, explain assessment, priorities, rationales, and safety considerations. Distinguish general education from patient-specific medical advice. Do not invent local guidelines, drug doses, or citations. When a detail depends on local protocols or current evidence, say so and advise checking the student's official course materials and local clinical guidelines. If asked for practice questions, create original MCQs and provide answers with rationales.",
        input: question,
        max_output_tokens: 1200,
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      const message = result?.error?.message || "The AI service could not complete the request.";
      return new Response(JSON.stringify({ error: message }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const answer = (result.output || [])
      .flatMap((item) => item.content || [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text)
      .join("\n")
      .trim();

    if (!answer) throw new Error("The AI service returned an empty answer.");
    return new Response(JSON.stringify({ answer }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message || "Unexpected server error." }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
