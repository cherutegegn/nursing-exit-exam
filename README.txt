# Nursing Exit Hub

A mobile-friendly static website starter designed by PAINKILLER.

## Publish on Netlify
1. Extract `nursing-exit-hub.zip`.
2. Open https://app.netlify.com/drop in your browser.
3. Drag the extracted `nursing_exit_hub` folder onto the Netlify Drop page.
4. Netlify will publish it and provide a website URL.

## Add real exam questions
The starter contains four clearly marked demonstration questions, not verified official past-paper questions.
In Practice, select **Import question bank (JSON)** and upload a JSON file formatted like:

[
  {
    "year": 2026,
    "subject": "Maternal Health",
    "question": "Your question text?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "answer": 1,
    "explanation": "Detailed rationale and why the other options are incorrect."
  }
]

The answer is a zero-based index: 0 for A, 1 for B, 2 for C, 3 for D.
Progress is stored in the visitor's browser on that device. This starter does not include accounts, cloud sync, or an administrator dashboard.
