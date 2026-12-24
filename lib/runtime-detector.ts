export type RuntimeLanguage =
  | "javascript"
  | "python"
  | "go"
  | "ruby"
  | "rust"
  | "static";

export interface DetectedRuntime {
  language: RuntimeLanguage;
  /** Vercel framework preset slug (or null for generic / serverless / static) */
  frameworkPreset: string | null;
  /** Human-friendly label shown in Pipeline XR UI & logs */
  displayName: string;
  /** Whether a Node/npm install + build step is expected */
  usesNode: boolean;
  /** Optional detected Python entrypoint (e.g. api/index.py, app/main.py, main.py, app.py) */
  entrypoint?: string | null;
  /** Short description of how Pipeline XR builds/runs this stack */
  buildHint: string;
}

export interface RuntimeManifests {
  filePaths: string[];
  packageJsonRaw?: string | null;
  requirementsTxtRaw?: string | null;
  pyprojectTomlRaw?: string | null;
  pipfileRaw?: string | null;
  goModRaw?: string | null;
  gemfileRaw?: string | null;
  cargoTomlRaw?: string | null;
}

const PYTHON_ENTRYPOINT_CANDIDATES = [
  "api/index.py",
  "api/app.py",
  "api/main.py",
  "app/main.py",
  "app/app.py",
  "src/main.py",
  "main.py",
  "app.py",
  "server.py",
  "index.py",
];

function normalizePaths(filePaths: string[]): string[] {
  return filePaths.map((p) => p.replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase());
}

function findExactOrSuffix(rawPaths: string[], candidate: string): string | null {
  const lower = candidate.toLowerCase();
  for (const p of rawPaths) {
    const clean = p.replace(/\\/g, "/").replace(/^\/+/, "");
    if (clean.toLowerCase() === lower) return clean;
  }
  return null;
}

function detectPythonEntrypoint(rawPaths: string[], isDjango: boolean): string | null {
  if (isDjango) {
    const wsgi = rawPaths.find((p) => /(?:^|\/)wsgi\.py$/i.test(p));
    if (wsgi) return wsgi.replace(/\\/g, "/").replace(/^\/+/, "");
  }
  for (const candidate of PYTHON_ENTRYPOINT_CANDIDATES) {
    const hit = findExactOrSuffix(rawPaths, candidate);
    if (hit) return hit;
  }
  const firstApiPy = rawPaths.find((p) => /^api\/[^/]+\.py$/i.test(p));
  if (firstApiPy) return firstApiPy.replace(/\\/g, "/").replace(/^\/+/, "");
  return null;
}

/**
 * Unified multi-language runtime detector for GitHub repos, .ZIP archives,
 * and Drag & Drop folders.
 */
export function detectProjectRuntime(manifests: RuntimeManifests): DetectedRuntime {
  const rawPaths = manifests.filePaths || [];
  const lowerPaths = normalizePaths(rawPaths);

  const hasFile = (name: string) => lowerPaths.includes(name.toLowerCase());

  // 1. JavaScript / TypeScript / Node.js (when package.json is present)
  if (manifests.packageJsonRaw || hasFile("package.json")) {
    if (manifests.packageJsonRaw) {
      try {
        const pkg = JSON.parse(manifests.packageJsonRaw) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
          scripts?: Record<string, string>;
        };
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        const buildScript = String(pkg.scripts?.build || "");

        if (deps.next) {
          return {
            language: "javascript",
            frameworkPreset: "nextjs",
            displayName: "Next.js",
            usesNode: true,
            buildHint: "Runs npm install and next build.",
          };
        }
        if (deps["@sveltejs/kit"]) {
          return {
            language: "javascript",
            frameworkPreset: "sveltekit",
            displayName: "SvelteKit",
            usesNode: true,
            buildHint: "Runs npm install and SvelteKit build.",
          };
        }
        if (deps.nuxt || deps.nuxt3) {
          return {
            language: "javascript",
            frameworkPreset: "nuxtjs",
            displayName: "Nuxt",
            usesNode: true,
            buildHint: "Runs npm install and Nuxt build.",
          };
        }
        if (deps.astro) {
          return {
            language: "javascript",
            frameworkPreset: "astro",
            displayName: "Astro",
            usesNode: true,
            buildHint: "Runs npm install and Astro build.",
          };
        }
        if (deps["@remix-run/react"] || buildScript.includes("remix")) {
          return {
            language: "javascript",
            frameworkPreset: "remix",
            displayName: "Remix",
            usesNode: true,
            buildHint: "Runs npm install and Remix build.",
          };
        }
        if (deps.gatsby) {
          return {
            language: "javascript",
            frameworkPreset: "gatsby",
            displayName: "Gatsby",
            usesNode: true,
            buildHint: "Runs npm install and Gatsby build.",
          };
        }
        if (deps["@angular/core"]) {
          return {
            language: "javascript",
            frameworkPreset: "angular",
            displayName: "Angular",
            usesNode: true,
            buildHint: "Runs npm install and Angular build.",
          };
        }
        if (deps.vite && deps.react) {
          return {
            language: "javascript",
            frameworkPreset: "vite",
            displayName: "Vite + React",
            usesNode: true,
            buildHint: "Runs npm install and vite build.",
          };
        }
        if (deps.vite && deps.vue) {
          return {
            language: "javascript",
            frameworkPreset: "vite",
            displayName: "Vite + Vue",
            usesNode: true,
            buildHint: "Runs npm install and vite build.",
          };
        }
        if (deps.vite) {
          return {
            language: "javascript",
            frameworkPreset: "vite",
            displayName: "Vite",
            usesNode: true,
            buildHint: "Runs npm install and vite build.",
          };
        }
        if (deps.express) {
          return {
            language: "javascript",
            frameworkPreset: "express",
            displayName: "Node.js · Express",
            usesNode: true,
            buildHint: "Runs Node.js Express serverless runtime.",
          };
        }
        if (deps.hono) {
          return {
            language: "javascript",
            frameworkPreset: "hono",
            displayName: "Node.js · Hono",
            usesNode: true,
            buildHint: "Runs Hono serverless runtime.",
          };
        }
        if (deps.react) {
          return {
            language: "javascript",
            frameworkPreset: "create-react-app",
            displayName: "React App",
            usesNode: true,
            buildHint: "Runs npm install and React production build.",
          };
        }
        return {
          language: "javascript",
          frameworkPreset: null,
          displayName: "Node.js / Web App",
          usesNode: true,
          buildHint: "Runs npm install and project build script.",
        };
      } catch {
        return {
          language: "javascript",
          frameworkPreset: null,
          displayName: "Node.js / Web App",
          usesNode: true,
          buildHint: "Runs npm install and project build script.",
        };
      }
    }
  }

  // 2. Python (FastAPI, Flask, Django, or generic ASGI/WSGI)
  const hasPythonManifest =
    hasFile("requirements.txt") ||
    hasFile("pyproject.toml") ||
    hasFile("pipfile") ||
    hasFile("manage.py") ||
    lowerPaths.some((p) => p.endsWith(".py") && (p.startsWith("api/") || p === "main.py" || p === "app.py"));

  if (hasPythonManifest) {
    const pyDeps = [
      manifests.requirementsTxtRaw || "",
      manifests.pyprojectTomlRaw || "",
      manifests.pipfileRaw || "",
    ]
      .join("\n")
      .toLowerCase();

    const isFastApi = /\bfastapi\b/.test(pyDeps);
    const isFlask = /\bflask\b/.test(pyDeps);
    const isDjango = /\bdjango\b/.test(pyDeps) || hasFile("manage.py");

    const entrypoint = detectPythonEntrypoint(rawPaths, isDjango);

    if (isFastApi) {
      return {
        language: "python",
        frameworkPreset: "fastapi",
        displayName: "Python · FastAPI",
        usesNode: false,
        entrypoint,
        buildHint: "Installs Python dependencies and runs ASGI FastAPI app.",
      };
    }
    if (isDjango) {
      return {
        language: "python",
        frameworkPreset: "django",
        displayName: "Python · Django",
        usesNode: false,
        entrypoint,
        buildHint: "Installs Python dependencies and runs WSGI Django app.",
      };
    }
    if (isFlask) {
      return {
        language: "python",
        frameworkPreset: "flask",
        displayName: "Python · Flask",
        usesNode: false,
        entrypoint,
        buildHint: "Installs Python dependencies and runs WSGI Flask app.",
      };
    }

    return {
      language: "python",
      frameworkPreset: null,
      displayName: "Python · API / Web",
      usesNode: false,
      entrypoint,
      buildHint: "Installs Python dependencies and runs serverless Python handlers.",
    };
  }

  // 3. Go (go.mod or api/*.go)
  if (
    manifests.goModRaw ||
    hasFile("go.mod") ||
    lowerPaths.some((p) => p.startsWith("api/") && p.endsWith(".go"))
  ) {
    return {
      language: "go",
      frameworkPreset: null,
      displayName: "Go · HTTP API",
      usesNode: false,
      entrypoint: rawPaths.find((p) => /^api\/[^/]+\.go$/i.test(p)) || null,
      buildHint: "Compiles Go serverless HTTP handlers using go.mod.",
    };
  }

  // 4. Ruby (Gemfile or api/*.rb)
  if (
    manifests.gemfileRaw ||
    hasFile("gemfile") ||
    lowerPaths.some((p) => p.startsWith("api/") && p.endsWith(".rb"))
  ) {
    return {
      language: "ruby",
      frameworkPreset: null,
      displayName: "Ruby · HTTP API",
      usesNode: false,
      entrypoint: rawPaths.find((p) => /^api\/[^/]+\.rb$/i.test(p)) || null,
      buildHint: "Installs gems from Gemfile and runs Ruby HTTP handlers.",
    };
  }

  // 5. Rust (Cargo.toml or api/*.rs)
  if (
    manifests.cargoTomlRaw ||
    hasFile("cargo.toml") ||
    lowerPaths.some((p) => p.startsWith("api/") && p.endsWith(".rs"))
  ) {
    return {
      language: "rust",
      frameworkPreset: null,
      displayName: "Rust · Serverless API",
      usesNode: false,
      entrypoint: rawPaths.find((p) => /^api\/[^/]+\.rs$/i.test(p)) || null,
      buildHint: "Compiles Rust handlers declared in Cargo.toml.",
    };
  }

  // 6. Default: Static HTML / CSS / JS
  return {
    language: "static",
    frameworkPreset: null,
    displayName: "Static HTML / CSS / JS",
    usesNode: false,
    buildHint: "Serves static HTML, CSS, JS, and assets directly from the edge.",
  };
}

/**
 * Generates a minimal routing config (`vercel.json`) for Python apps that have
 * an entrypoint outside `api/` and don't already define their own `vercel.json`.
 */
export function buildAutoRoutingConfig(
  runtime: DetectedRuntime,
  hasExistingConfig: boolean
): string | null {
  if (hasExistingConfig) return null;
  // FastAPI, Flask, and Django use native zero-config framework presets on the build cluster.
  // Only generate explicit routing for generic Python scripts outside `api/`.
  if (
    runtime.language === "python" &&
    !runtime.frameworkPreset &&
    runtime.entrypoint &&
    !runtime.entrypoint.startsWith("api/")
  ) {
    return JSON.stringify(
      {
        builds: [{ src: runtime.entrypoint, use: "@vercel/python" }],
        routes: [{ src: "/(.*)", dest: runtime.entrypoint }],
      },
      null,
      2
    );
  }
  return null;
}

/**
 * Friendly label list displayed on the homepage and dashboard uploader.
 */
export const SUPPORTED_RUNTIMES_CATALOG = [
  { group: "JavaScript / TypeScript", items: ["Next.js", "Vite + React", "Vite + Vue", "SvelteKit", "Nuxt", "Astro", "Remix", "Express", "Hono"] },
  { group: "Python", items: ["FastAPI", "Flask", "Django"] },
  { group: "Systems & Backend", items: ["Go", "Ruby", "Rust"] },
  { group: "Static Web", items: ["HTML / CSS / JS"] },
] as const;
