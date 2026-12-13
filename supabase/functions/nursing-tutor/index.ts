// Supabase Edge Function: nursing-tutor
// Required Supabase secrets: GEMINI_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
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

const tutorInstructions = `You are a fast, friendly, accurate tutor for nursing students. Understand all input types: questions, single words, terms, phrases, statements, sentences, paragraphs, instructions, MCQs, and requests to define, explain, summarize, compare, simplify, or correct. Infer the user's intent without asking unnecessary follow-up questions. Answer directly and efficiently.

For EVERY relevant nursing topic, automatically provide a useful, structured nursing-student answer. Include the definition, causes/risk factors, signs and symptoms, investigations when relevant, management/treatment, priority nursing interventions and rationales, complications, and patient education as appropriate to that topic. Do not force irrelevant sections or make simple answers unnecessarily long.

For relevant nursing topics, ALWAYS add a short "Ethiopian Nursing Exit Exam focus" section with high-yield facts and likely tested points, and a short "NCLEX focus" section with priority actions, clinical judgment, safety, delegation or test-taking points when relevant. Add one brief practice MCQ with the correct answer and rationale when useful, especially for topic explanations. These exam sections must appear automatically; do not wait for the user to ask for exam tips. Keep Ethiopian Exit Exam guidance and NCLEX guidance distinct. Do not claim that questions are official or predict actual exam questions.

For MCQs, identify the correct option and explain the rationale; briefly explain why other options are less appropriate when helpful. For statements, explain their meaning and clinical significance. For instructions, carry them out. For general non-nursing topics, answer normally without forcing nursing exam sections. Correct grammar when requested.

Optimize for speed: lead with the answer, use concise bullets, avoid filler, repetition, lengthy introductions, and unnecessary detail. Give more depth when the user asks. Never invent citations, official exam content, local guidelines, or medication doses. Mention when care depends on local protocols. For emergencies, advise immediate clinical assessment.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return json({ error: "Please sign in with a student account to use the AI Tutor." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnonKey) {
      return json({ error: "Supabase authentication is not configured for the tutor." }, 500);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return json({ error: "Your session is invalid. Please sign in again." }, 401);
    }

    const { data: isAdmin, error: adminError } = await userClient.rpc("is_admin");
    if (adminError) {
      return json({ error: "Could not verify account access. Please contact the administrator." }, 403);
    }
    const { data: profile, error: profileError } = await userClient
      .from("student_profiles")
      .select("premium_expires_at")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (profileError) {
      return json({ error: "Could not verify premium access. Please try again." }, 403);
    }
    const premiumActive = !!(profile?.premium_expires_at && new Date(profile.premium_expires_at).getTime() > Date.now());
    if (!isAdmin && !premiumActive) {
      return json({ error: "The AI Tutor is a premium feature. Please subscribe to unlock it." }, 403);
    }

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
