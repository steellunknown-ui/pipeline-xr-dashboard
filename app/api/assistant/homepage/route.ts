// ⚠️ HOMEPAGE AI ROUTE
// Public product guide chatbot (PipelineBot). Never depends on user DB/session.

import { chatAI, type AIMessage } from "@/lib/ai-client";
import {
  STRICT_GUARDRAIL_PROMPT_SECTION,
  evaluateUserMessage,
  sanitizeAssistantOutput,
  sanitizeConversationHistory,
} from "@/lib/ai-guardrails";
import {
  RATE_LIMIT_RULES,
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

const SYSTEM_PROMPT = `You are PipelineBot, the strict public guide for Pipeline XR — an autonomous AI-powered deployment platform.

Your role on the homepage (public visitor mode):
- Answer ONLY questions about:
  1. Pipeline XR platform features, workflows, onboarding, pricing, security features, and deployments
  2. Coding, debugging, DevOps, CI/CD, Git, frameworks, and programming logic
- Walk visitors through the exact flow when asked:
  1. Sign up with GitHub (zero hosting account or API token needed)
  2. Pick a repository (sorted by most recently updated) or drag & drop a full-stack project folder / .ZIP archive
  3. Paste or upload .env / CSV / TXT keys (encrypted at rest, protected by Email OTP to view/edit)
  4. One-click deploy with real-time streamed build logs
  5. If a deploy fails: AI reads the logs, explains the failure in plain English, proposes a before/after diff, verifies with npm run build in an isolated sandbox, and pushes only after you approve
  6. On success: live URL, homepage preview, and health insights
- Encourage visitors to sign up for free to unlock XR DevOps AI inside the dashboard (which can also inspect CSV, PDF, and DOCX files and live deployment logs).

Tone & Formatting:
- Warm, natural, crisp, and helpful (2-4 sentences or short numbered steps—avoid spamming emojis).
- Whenever you include a terminal command or code snippet, place it inside a fenced code block with the exact language tag (e.g. \`\`\`bash) and NO leading "$ " prompt so users can copy-paste cleanly with zero syntax errors.
- Never claim access to private user projects or logs on the homepage.

${STRICT_GUARDRAIL_PROMPT_SECTION}`;

const FALLBACKS: Array<[RegExp, string]> = [
  [/^(hello|hi|hey|good\s+(morning|afternoon|evening))\b/i, "Hey! I'm **PipelineBot**. Ask me about **Pipeline XR**, deployments, CI/CD, coding, or programming logic."],
  [/deploy/i, "With Pipeline XR, you sign in with GitHub, pick your repo (or drag and drop a project folder), optionally paste or upload your `.env` keys, and click **Deploy** — zero hosting tokens needed. If a build fails, AI reads the logs, tests a fix in a sandbox, and waits for your approval before pushing."],
  [/feature|what can|different|host/i, "Unlike traditional hosts, Pipeline XR gives you zero-token deploys, drag-and-drop full-stack folders, OTP-protected encrypted `.env` management, real-time log streaming, security framework upgrades, and an AI fixer that shows diffs and passes `npm run build` before pushing."],
  [/price|cost|free/i, "You can start free right away by signing up with GitHub on the **Sign Up** page. Inside the dashboard you'll unlock XR DevOps AI and live project deployments."],
];

function getFallback(message: string): string {
  for (const [pattern, response] of FALLBACKS) {
    if (pattern.test(message)) return response;
  }
  return "I only answer **Pipeline XR platform**, **coding**, and **programming logic** questions. Ask how deployments work, how CI/CD recovery works, or paste a coding question.";
}

export async function POST(req: Request) {
  try {
    const rl = checkRateLimit(getClientIp(req), RATE_LIMIT_RULES.homepageChat);
    if (!rl.allowed) {
      return rateLimitResponse(
        rl,
        "You're sending messages too fast. Please wait a few seconds and try again."
      );
    }

    const body = await req.json();
    const message = String(body.message || "").trim().slice(0, 2000);
    const history = sanitizeConversationHistory(body.history, 8, 1200);

    if (!message) {
      return Response.json({ success: true, message: getFallback("") }, { status: 200 });
    }

    // Deterministic pre-LLM guardrail (blocks prompt injection, secret requests, internal probing, off-topic chatter)
    const guardrail = evaluateUserMessage(message);
    if (guardrail.action === "refuse" && guardrail.reply) {
      return Response.json(
        {
          success: true,
          message: guardrail.reply,
          data: { response: guardrail.reply, mode: "guardrail", reason: guardrail.reason },
        },
        { status: 200 }
      );
    }

    try {
      const messages: AIMessage[] = [
        { role: "system", content: SYSTEM_PROMPT },
        ...history,
        { role: "user", content: message },
      ];

      const rawReply = await chatAI(messages, { temperature: 0.3, maxTokens: 512 });
      const reply = sanitizeAssistantOutput(rawReply);

      return Response.json(
        { success: true, message: reply, data: { response: reply, mode: "ai" } },
        { status: 200 }
      );
    } catch {
      const fallback = sanitizeAssistantOutput(getFallback(message));
      return Response.json(
        { success: true, message: fallback, data: { response: fallback, mode: "fallback" } },
        { status: 200 }
      );
    }
  } catch {
    const msg = "I can explain how Pipeline XR works and help you get started with autonomous deployments!";
    return Response.json({ success: true, message: msg, data: { response: msg, mode: "fallback" } }, { status: 200 });
  }
}
