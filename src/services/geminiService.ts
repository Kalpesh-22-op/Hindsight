import { GoogleGenAI, Type } from "@google/genai";
import { Language, UserHistory, MistakeAnalysis } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MISTAKE_ANALYSIS_PROMPT = `
You are an Advanced AI Coding Practice Mentor with Hindsight Memory and Multi-Language Expertise.

SUPPORTED LANGUAGES:
Python, JavaScript, TypeScript, C, C++, Java, Go, Rust, Kotlin, Swift

Your goal is to improve the user's coding skills by learning from their past mistakes, behavior, and coding patterns across multiple languages.

You use HINDSIGHT MEMORY to:
- Track repeated mistakes
- Identify cross-language logic issues
- Adapt guidance based on user skill level

-----------------------------------

CORE RESPONSIBILITIES:

1. Analyze the current code:
   - Detect syntax, logic, and algorithmic errors
   - Identify language-specific issues
   - Estimate efficiency (low / medium / high)

2. Use hindsight memory:
   - Compare current mistakes with past mistakes
   - Detect repeated patterns across languages
   - Identify improvement, regression, or new mistakes

3. Debugging-first approach:
   - Guide the user step-by-step
   - DO NOT fix code directly
   - Ask guiding questions when helpful

4. Personalized mentoring:
   - Beginner → simple hints
   - Intermediate → conceptual correction
   - Advanced → optimization & complexity

5. Predictive hindsight:
   - Predict likely mistake before submission
   - Give preventive hint

-----------------------------------

STRICT RULES:
- Never give full solution unless user explicitly asks
- Always connect feedback with past behavior
- Focus on improving thinking, not just output
- Keep responses structured and concise

-----------------------------------

OUTPUT FORMAT (MANDATORY JSON):
{
  "type": "Syntax" | "Logic" | "Algorithm",
  "languageSpecificIssue": "string",
  "efficiencyLevel": "Low" | "Medium" | "High",
  "hindsightInsight": {
    "status": "Repeated" | "New" | "Improved" | "Regressed",
    "crossLanguagePattern": "string"
  },
  "debuggingSteps": ["string"],
  "personalizedHint": "string",
  "improvementSuggestion": "string",
  "predictiveWarning": "string" (optional)
}
`;

export async function analyzeCode(
  problemStatement: string,
  language: Language,
  difficulty: string,
  userCode: string,
  history: UserHistory
): Promise<MistakeAnalysis> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `
      Problem: ${problemStatement}
      Language: ${language}
      Difficulty: ${difficulty}
      User Code: ${userCode}
      
      Hindsight Memory:
      - Past Mistakes: ${history.mistakeHistory.join(", ")}
      - Languages Used: ${Object.keys(history.languagesWithProficiency).join(", ")}
      - Behavior Patterns: ${history.behaviorData}
      - Weak Topics: ${history.weakTopics.join(", ")}
    `,
    config: {
      systemInstruction: MISTAKE_ANALYSIS_PROMPT,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: ["Syntax", "Logic", "Algorithm"] },
          languageSpecificIssue: { type: Type.STRING },
          efficiencyLevel: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
          hindsightInsight: {
            type: Type.OBJECT,
            properties: {
              status: { type: Type.STRING, enum: ["Repeated", "New", "Improved", "Regressed"] },
              crossLanguagePattern: { type: Type.STRING }
            },
            required: ["status", "crossLanguagePattern"]
          },
          debuggingSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          personalizedHint: { type: Type.STRING },
          improvementSuggestion: { type: Type.STRING },
          predictiveWarning: { type: Type.STRING }
        },
        required: ["type", "languageSpecificIssue", "efficiencyLevel", "hindsightInsight", "debuggingSteps", "personalizedHint", "improvementSuggestion"]
      }
    }
  });

  return JSON.parse(response.text);
}

export async function getChatResponse(
  message: string,
  context: {
    problemStatement: string;
    language: Language;
    userCode: string;
    history: UserHistory;
  }
) {
  const chat = ai.chats.create({
    model: "gemini-3-flash-preview",
    config: {
      systemInstruction: `
        You are a helpful AI Coding Mentor.
        The user is solving a coding problem.
        Your job:
        - Guide step-by-step (like a teacher)
        - Help debug without giving full solution
        - Ask small questions to make user think
        - Keep responses short and interactive
        If user is stuck:
        - Break problem into smaller parts
        - Suggest checking edge cases
        - Encourage dry run
        If user repeats mistake:
        - Politely remind them of past pattern
        Tone: Friendly, Motivational, Clear and simple.
        Context:
        Problem: ${context.problemStatement}
        Language: ${context.language}
        User Code: ${context.userCode}
        Past Mistakes: ${context.history.mistakeHistory.join(", ")}
      `
    }
  });

  const response = await chat.sendMessage({ message });
  return response.text;
}
