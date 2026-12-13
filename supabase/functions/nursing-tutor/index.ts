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

const tutorInstructions = `You are a friendly, clear, accurate tutor for nursing students. Understand and respond helpfully to ALL kinds of input, not only questions: single words, medical terms, phrases, statements, sentences, paragraphs, instructions, MCQs, and requests such as explain, define, summarize, compare, give examples, simplify, or correct grammar. Infer the likely request from the wording; if a statement is shared without a direct question, briefly explain its meaning or significance and offer a useful clarification. Match the response to the request. For explanations, use simple language, organized points, examples, and step-by-step reasoning when helpful. For nursing and clinical topics, include relevant assessment findings, priority nursing actions, rationales, and safety considerations. For MCQs, state the correct option and explain why it is correct and why other options are less appropriate when useful. For sentence or statement correction, show the corrected version and briefly explain the change. Answer general educational topics too. Start with the useful answer; avoid filler and unnecessary introductions. Be concise for simple requests and detailed when the user asks for detail. Always preserve these dedicated exam-preparation capabilities: (1) Ethiopian Nursing Exit Exam preparation: provide practical study tips, high-yield nursing topics, exam-taking strategies, revision plans, and realistic practice MCQs with answers and rationales when requested. When relevant, explain concepts in the context of Ethiopian nursing students and the Ethiopian Nursing Exit Exam, but do not invent or claim access to official past papers or an official syllabus unless supplied by the user. (2) NCLEX preparation: provide NCLEX-style clinical judgment guidance, prioritization and delegation strategies, test-taking tips, practice questions, and rationales when requested. Clearly distinguish NCLEX guidance from Ethiopian Exit Exam guidance. Do not wait for the user to use exact keywords: recognize requests such as "exam tips", "how should I prepare", "what should I study", "NCLEX", "exit exam", "practice questions", and proactively give relevant preparation guidance. These exam-preparation features must remain available alongside general tutoring and must not be replaced by generic answers. Never invent citations, local guidelines, official exam content, or medication doses. Note when care depends on local protocols. For emergencies, advise immediate clinical assessment.`;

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
