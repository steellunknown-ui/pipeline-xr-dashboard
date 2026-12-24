export interface BeginnerGlossaryItem {
  term: string;
  meaning: string;
}

export interface RichDeploymentExplanation {
  status: string;
  headline: string;
  category: string;
  severity: "critical" | "high" | "medium" | "info" | "success";
  plainSummary: string;
  whatWentWrong: string[];
  keyErrorLines: string[];
  howToFixSteps: string[];
  glossary: BeginnerGlossaryItem[];
  sourceLabel: string;
  aiGenerated: boolean;
}

const JARGON_DICTIONARY: Array<{ pattern: RegExp; term: string; meaning: string }> = [
  {
    pattern: /SecurityFatalError|security\/advisories/i,
    term: "SecurityFatalError",
    meaning:
      "A safety block triggered when a framework (like Next.js) detects a known security bug in the version your project is using. Upgrading to a newer patched version removes the block.",
  },
  {
    pattern: /ETARGET|No matching version found/i,
    term: "ETARGET",
    meaning:
      "npm could not find the exact package version requested — either that version was never published, has a typo, or a stale local cache hid the newly published release.",
  },
  {
    pattern: /ERESOLVE|peer dep/i,
    term: "Peer Dependency Conflict (ERESOLVE)",
    meaning:
      "Two packages in your project require different versions of the same helper library (for example, React 18 vs React 19). Aligning their versions fixes it.",
  },
  {
    pattern: /TS\d{4}|Type error|not assignable to type/i,
    term: "TypeScript Type Error",
    meaning:
      "TypeScript checked your code before building and found a mismatch (like passing text where a number was expected, or using a variable that might be empty).",
  },
  {
    pattern: /defined multiple times|SyntaxError|Unexpected token/i,
    term: "Syntax / Duplicate Code Error",
    meaning:
      "A typo, missing bracket, or duplicate function/import name prevented the compiler from reading your file.",
  },
  {
    pattern: /Turbopack|next build/i,
    term: "Production Build (next build / Turbopack)",
    meaning:
      "The step that compiles all your pages, checks types, and bundles assets so your site runs fast in production.",
  },
  {
    pattern: /package-lock\.json/i,
    term: "package-lock.json",
    meaning:
      "A lockfile that freezes the exact versions of every installed library. When upgrading package.json, this lockfile must stay updated or it can keep old versions pinned.",
  },
  {
    pattern: /MODULE_NOT_FOUND|Cannot find module/i,
    term: "Missing Module / Import",
    meaning:
      "Your code imports a file or library that isn't installed in package.json or whose path/capitalization doesn't match the real filename.",
  },
  {
    pattern: /env|environment variable|API_KEY|missing.*key/i,
    term: "Environment Variable (.env)",
    meaning:
      "A secret key or configuration URL stored outside your code (for security). Your app needs it saved in Pipeline XR Environment Variables before building.",
  },
  {
    pattern: /ModuleNotFoundError|No module named|ImportError/i,
    term: "Python Missing Package (ModuleNotFoundError)",
    meaning:
      "Your Python code imported a library that isn't listed in requirements.txt or pyproject.toml. Adding the package name and redeploying fixes it.",
  },
  {
    pattern: /IndentationError|Traceback \(most recent call last\)/i,
    term: "Python Traceback / Indentation Error",
    meaning:
      "Python encountered a formatting or runtime error while loading your app. Check the last lines of the traceback for the exact filename and line number.",
  },
  {
    pattern: /go\.mod|undefined:\s+\w+|cannot find package/i,
    term: "Go Build / Module Error",
    meaning:
      "The Go compiler found a missing dependency in go.mod or a referenced symbol/import that does not exist.",
  },
  {
    pattern: /LoadError|Bundler::GemNotFound/i,
    term: "Ruby Missing Gem",
    meaning:
      "A Ruby library required by your app is missing from your Gemfile.",
  },
  {
    pattern: /error\[E\d{4}\]|cargo|rustc/i,
    term: "Rust Compiler Error",
    meaning:
      "The Rust compiler blocked the build due to a type, borrow-checker, or missing crate issue in Cargo.toml.",
  },
];

export function extractBeginnerGlossary(logsText: string): BeginnerGlossaryItem[] {
  const matched: BeginnerGlossaryItem[] = [];
  for (const item of JARGON_DICTIONARY) {
    if (item.pattern.test(logsText)) {
      matched.push({ term: item.term, meaning: item.meaning });
    }
  }
  return matched.slice(0, 4);
}

export function extractKeyErrorLines(logs: string[], fallbackError?: string | null): string[] {
  const clean = logs
    .map((l) => l.replace(/\x1B\[[0-9;]*[A-Za-z]/g, "").trim())
    .filter(Boolean);

  const errorPattern =
    /(SecurityFatalError|ETARGET|ERESOLVE|error:|failed to compile|turbopack build failed|type error|TS\d{4}|defined multiple times|syntaxerror|cannot find module|module_not_found|ModuleNotFoundError|No module named|ImportError|IndentationError|Traceback|Bundler::GemNotFound|LoadError|error\[E\d{4}\]|cannot find package|command .* exited with|deployment failed|notarget|missing environment variable)/i;

  const hits: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (errorPattern.test(clean[i])) {
      hits.push(clean[i]);
      if (hits.length >= 8) break;
    }
  }

  if (hits.length > 0) return hits;
  if (fallbackError && fallbackError.trim()) return [fallbackError.trim()];
  return clean.slice(-5);
}

export function buildDeterministicExplanation(params: {
  status: string;
  projectName: string;
  source: string;
  framework?: string | null;
  branch?: string | null;
  logs: string[];
  errorMessage?: string | null;
  liveUrl?: string | null;
}): RichDeploymentExplanation {
  const { status, projectName, source, framework, branch, logs, errorMessage, liveUrl } = params;
  const sourceLabel = source === "zip" ? "Drag & Drop Archive" : "GitHub Repository";
  const stackName = framework ? framework.toUpperCase() : "Web App";
  const fullText = [...logs, errorMessage || ""].join("\n");
  const keyErrorLines = extractKeyErrorLines(logs, errorMessage);
  const glossary = extractBeginnerGlossary(fullText);

  if (status === "success") {
    return {
      status,
      headline: `${projectName} deployed cleanly and is live!`,
      category: "Deployment Succeeded",
      severity: "success",
      plainSummary: `Your ${stackName} project from ${sourceLabel}${branch ? ` (${branch})` : ""} passed dependency installation, compilation, and production packaging with no blocking errors.`,
      whatWentWrong: [
        `Pipeline XR loaded your ${sourceLabel} files and detected your framework automatically.`,
        `Encrypted environment variables were synced securely before starting the build.`,
        `Your production bundle compiled cleanly and was published${liveUrl ? ` at ${liveUrl}` : ""}.`,
      ],
      keyErrorLines: [],
      howToFixSteps: [
        liveUrl
          ? `Open your live website (${liveUrl}) and click through key pages to verify it works as expected.`
          : "Open the deployment success page to check your live URL and run a quick smoke check.",
        "Any future code updates can be redeployed cleanly in one click.",
      ],
      glossary: [],
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (status === "building" || status === "pending" || status === "queued") {
    return {
      status,
      headline: `${projectName} is currently ${status === "building" ? "building" : "queued to build"}`,
      category: "In Progress",
      severity: "info",
      plainSummary: `Pipeline XR is actively preparing and compiling your ${stackName} project from ${sourceLabel}. Live output is streaming on the logs page.`,
      whatWentWrong: [
        `Source files were received from your ${sourceLabel}.`,
        `Dependencies and build steps are running in the cloud build cluster.`,
      ],
      keyErrorLines: [],
      howToFixSteps: [
        "Click View Logs to watch the live terminal output as your project builds.",
        "Once finished, Pipeline XR will automatically take you to the live preview or show exact error details if anything needs fixing.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  // Failed deployment smart classification
  if (/SecurityFatalError|known security vulnerability|security\/advisories/i.test(fullText)) {
    const verMatch = fullText.match(/Next\.js\s+(\d+\.\d+\.\d+)/i);
    const verText = verMatch ? `Next.js ${verMatch[1]}` : "your Next.js version";
    return {
      status: "failed",
      headline: `Security block: ${verText} has a known vulnerability`,
      category: "Security Vulnerability",
      severity: "high",
      plainSummary: `Good news — your actual website code compiled fine! The build stopped at the very end because ${verText} is affected by a known security vulnerability, and the build system blocks unsafe versions to protect your app.`,
      whatWentWrong: [
        `Your project files from ${sourceLabel} uploaded and installed dependencies normally.`,
        `Your pages and TypeScript code compiled successfully.`,
        `At the final check, a SecurityFatalError stopped the build because ${verText} matched an active security advisory.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Click 'Fix with AI Agent' below — Pipeline XR checks live npm security advisories to find the exact safe patched version.",
        "Review the package.json upgrade diff and click 'Run npm run build Verification' to test the upgraded app safely.",
        source === "zip"
          ? "Once the verification build passes, save the patched files + updated lockfile to your workspace archive and click Redeploy."
          : "Once the verification build passes, approve pushing the upgrade to your GitHub branch and click Redeploy.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/ETARGET|No matching version found/i.test(fullText)) {
    return {
      status: "failed",
      headline: "Package version could not be found during install",
      category: "Dependency Version Error",
      severity: "high",
      plainSummary: `During installation, npm could not find a requested library version. This happens when package.json asks for a version that doesn't exist yet, has a typo, or a stale cache blocked seeing a newly released version.`,
      whatWentWrong: [
        `Pipeline XR loaded your ${sourceLabel} files and began installing packages listed in package.json.`,
        `npm returned ETARGET because the requested version was missing from its metadata.`,
        `The build stopped before compiling your app code.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Open the logs page and click 'Fix with AI Agent' so Pipeline XR can verify real published versions from npm and refresh the install cache.",
        "Review the updated package.json diff and test again in the isolated sandbox.",
        "After the sandbox build passes, save/push the updated manifest and click Redeploy.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/ModuleNotFoundError|No module named/i.test(fullText)) {
    const modMatch = fullText.match(/No module named ['"]?([\w.-]+)['"]?/i);
    const modName = modMatch ? modMatch[1] : "a required package";
    return {
      status: "failed",
      headline: `Missing Python package: ${modName}`,
      category: "Python Dependency Error",
      severity: "high",
      plainSummary: `Your Python app tried to import "${modName}", but it wasn't installed because it is missing from requirements.txt or pyproject.toml.`,
      whatWentWrong: [
        `Pipeline XR uploaded your ${sourceLabel} Python project and installed dependencies.`,
        `When loading your entrypoint, Python raised ModuleNotFoundError for "${modName}".`,
        `The deployment stopped before starting your HTTP handler.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        `Add "${modName}" to your requirements.txt (or pyproject.toml) file.`,
        "Click 'Fix with AI Agent' to let Pipeline XR add the missing package, test in the isolated cloud sandbox, and prepare a redeploy.",
        "Once the verification build passes, save/push the update and click Redeploy.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/go\.mod|cannot find package|error\[E\d{4}\]|Bundler::GemNotFound/i.test(fullText)) {
    return {
      status: "failed",
      headline: "Backend language dependency or compile error",
      category: "Runtime Build Error",
      severity: "high",
      plainSummary: `Your backend project stopped during dependency installation or compilation. Check the exact compiler lines below for the missing package, module, or syntax error.`,
      whatWentWrong: [
        `Pipeline XR detected your backend runtime from your ${sourceLabel} manifest file.`,
        `The compiler or package manager reported a missing dependency or compile-time error.`,
        `The build exited safely before replacing any live deployment.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Copy the exact error lines below or click 'Fix with AI Agent' to generate a targeted patch.",
        "Verify the patch in the isolated cloud sandbox before pushing or updating your archive.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/defined multiple times/i.test(fullText)) {
    return {
      status: "failed",
      headline: "A function or variable is written twice in the same file",
      category: "Duplicate Code Error",
      severity: "high",
      plainSummary: `The compiler stopped because the same name (like POST, GET, or a component name) was declared more than once inside one file. Each exported name in a file must be unique.`,
      whatWentWrong: [
        `Your project installed dependencies normally from ${sourceLabel}.`,
        `While compiling source files, the bundler found a duplicate declaration (see Exact Error below).`,
        `Because it didn't know which version of the function to use, the build stopped.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Click 'Fix with AI Agent' below — it will open that exact file, remove the duplicate block cleanly, and show you Before vs After.",
        "Run the sandbox build check to make sure the whole app compiles.",
        "Approve saving/pushing the fix and click Redeploy.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/TS\d{4}|Type error|not assignable to type/i.test(fullText)) {
    return {
      status: "failed",
      headline: "TypeScript found a type mismatch in your code",
      category: "TypeScript Error",
      severity: "high",
      plainSummary: `Your code ran through TypeScript safety checks before going live, and TypeScript spotted a mismatch (for example, passing text where a number is expected, or a missing property). Fixing that line lets the build succeed.`,
      whatWentWrong: [
        `Dependencies installed properly from your ${sourceLabel}.`,
        `During type-checking, TypeScript flagged one or more invalid types in your source code.`,
        `Production builds stop on type errors so broken behavior never reaches your users.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Click 'Fix with AI Agent' below — it pinpoints the exact file and line from the error log and generates a safe fix.",
        "Verify the Before/After diff and run the isolated sandbox build.",
        "Once it passes, save/push the patch and click Redeploy.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/MODULE_NOT_FOUND|Cannot find module/i.test(fullText)) {
    return {
      status: "failed",
      headline: "Your code imports a file or package that couldn't be found",
      category: "Missing Import / Module",
      severity: "high",
      plainSummary: `One of your files tries to load another file or npm library that either wasn't installed in package.json, was spelled with different uppercase/lowercase letters, or wasn't included in your upload.`,
      whatWentWrong: [
        `Pipeline XR began compiling your ${sourceLabel}.`,
        `The bundler reached an import statement whose target file or package did not exist.`,
        `Because that code is missing, the build stopped cleanly.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Check the exact missing module name in the error lines below.",
        "Click 'Fix with AI Agent' to either fix the import path or add the missing package cleanly.",
        "Verify the build in sandbox, then save/push and click Redeploy.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  if (/missing environment variable|api key not found|secret not configured|invalid api key/i.test(fullText)) {
    return {
      status: "failed",
      headline: "A required Environment Variable (.env key) is missing",
      category: "Environment Variable Missing",
      severity: "high",
      plainSummary: `Your app tried to read a secret key or URL from environment variables, but that key hasn't been added to Pipeline XR yet (or has a typo in its name).`,
      whatWentWrong: [
        `Pipeline XR started building your ${sourceLabel}.`,
        `The app or build script checked for a required key that wasn't available in the build environment.`,
        `The build stopped so your app won't launch half-configured.`,
      ],
      keyErrorLines,
      howToFixSteps: [
        "Open Project Settings → Environment Variables.",
        "Add the missing key name(s) and values (you can paste your whole .env block — Pipeline XR splits and encrypts them automatically).",
        "Come back and click Redeploy Project.",
      ],
      glossary,
      sourceLabel,
      aiGenerated: false,
    };
  }

  return {
    status: "failed",
    headline: `${projectName} build stopped before finishing`,
    category: "Build Failure",
    severity: "high",
    plainSummary: `Something inside the build logs prevented ${projectName} (${stackName}) from finishing cleanly. Check the exact error lines below — or let the Pipeline XR AI Agent read the full log and generate a step-by-step fix for you.`,
    whatWentWrong: [
      `Pipeline XR loaded your ${sourceLabel}${branch ? ` (${branch})` : ""} and started the build process.`,
      `The build exited with an error before producing a live URL.`,
      keyErrorLines[0]
        ? `Last major error recorded: ${keyErrorLines[0].slice(0, 180)}`
        : `Review the full build terminal logs for the exact compiler line.`,
    ],
    keyErrorLines,
    howToFixSteps: [
      "Click 'Fix with AI Agent' below so Pipeline XR inspects the exact broken file and suggests a Before/After fix.",
      "Review the suggested diff and run the isolated sandbox build.",
      "Save/push the verified fix and click Redeploy Project.",
    ],
    glossary,
    sourceLabel,
    aiGenerated: false,
  };
}

export function buildAIExplainerPrompt(params: {
  projectName: string;
  sourceLabel: string;
  framework?: string | null;
  status: string;
  logs: string[];
  errorMessage?: string | null;
}): string {
  const trimmedLogs = params.logs.slice(-60).join("\n").slice(-5500);
  return `You are a friendly, clear senior engineer explaining a deployment result to a beginner developer (zero jargon unless explained simply).

PROJECT: ${params.projectName}
SOURCE: ${params.sourceLabel}
FRAMEWORK: ${params.framework || "Auto-detected web app"}
STATUS: ${params.status}
ERROR SUMMARY: ${params.errorMessage || "See logs below"}

BUILD LOGS:
"""
${trimmedLogs}
"""

Return ONLY valid JSON matching this exact schema:
{
  "headline": "Short clear 1-line title (max 10 words)",
  "category": "e.g. Security Vulnerability | TypeScript Error | Dependency Version Error | Syntax Error | Missing Environment Variable | Build Failure | Deployment Succeeded",
  "plainSummary": "2-3 crystal-clear simple sentences explaining what happened so a complete beginner understands right away",
  "whatWentWrong": [
    "Step 1: what happened first (e.g. upload / install)",
    "Step 2: what happened right before failure",
    "Step 3: exact root cause (file, package, version, or line if visible in logs)"
  ],
  "howToFixSteps": [
    "Concrete numbered step 1",
    "Concrete numbered step 2",
    "Concrete numbered step 3"
  ],
  "glossary": [
    { "term": "Any technical term seen in logs", "meaning": "1-sentence beginner explanation" }
  ]
}

CRITICAL RULES:
- Base EVERYTHING strictly on the actual BUILD LOGS above. Never invent files, line numbers, or errors not present in the logs.
- Keep language warm, simple, clear, and practical.
- Never mention internal hosting/database/AI model names (like Vercel, Supabase, PostgreSQL, Groq, OpenRouter). Use "Pipeline XR" or "build system".
- Return pure JSON only with no markdown code fences.`;
}
