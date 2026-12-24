import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase-server";
import { DeploymentEngine } from "@/lib/deployment-engine";
import { buildNamespacedVercelSlug, detectFrameworkFromPackageJson } from "@/lib/vercel-deploy";
import { parseEnvText } from "@/lib/env-parser";
import { encryptSecret } from "@/lib/crypto";
import JSZip from "jszip";

const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const BUCKET_NAME = "deployments";

function getAdminSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function POST(req: Request) {
  try {
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const rawName = String(formData.get("projectName") || "").trim();
    const envText = String(formData.get("envText") || "").trim();

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: "Please upload a valid .zip package." },
        { status: 400 }
      );
    }

    if (!file.name.toLowerCase().endsWith(".zip")) {
      return NextResponse.json(
        { success: false, error: "Only .zip packages or packed project folders are supported." },
        { status: 400 }
      );
    }

    if (file.size > MAX_ZIP_BYTES) {
      return NextResponse.json(
        { success: false, error: "Package exceeds 50MB limit after skipping node_modules." },
        { status: 400 }
      );
    }

    const zipBuffer = Buffer.from(await file.arrayBuffer());

    // Inspect archive cleanly to verify files exist & detect framework (e.g. vite / nextjs)
    let detectedFramework: string | null = null;
    let fileCount = 0;
    try {
      const zip = await JSZip.loadAsync(zipBuffer);
      for (const [entryPath, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        fileCount++;
        const base = entryPath.split("/").pop();
        if (base === "package.json" && !detectedFramework) {
          const pkgContent = await entry.async("string");
          detectedFramework = detectFrameworkFromPackageJson(pkgContent);
        }
      }
    } catch {
      return NextResponse.json(
        { success: false, error: "Corrupted or unreadable .zip archive." },
        { status: 400 }
      );
    }

    if (fileCount === 0) {
      return NextResponse.json(
        { success: false, error: "Archive is empty after filtering ignored directories." },
        { status: 400 }
      );
    }

    const derivedName =
      rawName ||
      file.name
        .replace(/\.zip$/i, "")
        .replace(/[^a-zA-Z0-9-_ ]/g, "-")
        .trim() ||
      `app-${Date.now()}`;

    const projectSlug = buildNamespacedVercelSlug(user.id, `${derivedName}-${Date.now().toString(36).slice(-4)}`);
    const objectPath = `uploads/${user.id}/${projectSlug}/source.zip`;

    const admin = getAdminSupabase();
    const { data: buckets } = await admin.storage.listBuckets();
    if (!buckets?.some((b) => b.name === BUCKET_NAME)) {
      await admin.storage.createBucket(BUCKET_NAME, {
        public: false,
        fileSizeLimit: MAX_ZIP_BYTES,
      });
    }

    const { error: uploadError } = await admin.storage
      .from(BUCKET_NAME)
      .upload(objectPath, zipBuffer, {
        contentType: "application/zip",
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        { success: false, error: `Failed to store project package: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const parsedEnvs = envText ? parseEnvText(envText) : [];
    const envFingerprint =
      parsedEnvs.length > 0
        ? crypto
            .createHash("sha256")
            .update(parsedEnvs.map((e) => `${e.key}=${e.value}`).join("\n"))
            .digest("hex")
            .slice(0, 16)
        : null;

    const projectType = detectedFramework ? "FRAMEWORK" : "STATIC";
    const { data: project, error: projectErr } = await supabase
      .from("projects")
      .insert({
        name: derivedName,
        user_id: user.id,
        source_type: "zip",
        zip_url: `${BUCKET_NAME}/${objectPath}`,
        project_type: projectType,
        framework: detectedFramework,
        project_slug: projectSlug,
        requires_env: parsedEnvs.length > 0,
      })
      .select()
      .single();

    if (projectErr || !project) {
      return NextResponse.json(
        { success: false, error: projectErr?.message || "Failed to create project record." },
        { status: 500 }
      );
    }

    if (parsedEnvs.length > 0) {
      await supabase.from("environment_variables").insert(
        parsedEnvs.map((ev) => ({
          key: ev.key,
          value: encryptSecret(ev.value),
          environment: "production",
          project_id: project.id,
          user_id: user.id,
        }))
      );
    }

    const { data: deployment, error: deployErr } = await supabase
      .from("deployments")
      .insert({
        project_id: project.id,
        environment: "production",
        branch: "upload",
        status: "pending",
        user_id: user.id,
        source: "zip",
        env_fingerprint: envFingerprint,
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (deployErr || !deployment) {
      return NextResponse.json(
        { success: false, error: deployErr?.message || "Failed to queue deployment." },
        { status: 500 }
      );
    }

    await supabase.from("deployment_logs").insert({
      deployment_id: deployment.id,
      user_id: user.id,
      message: "📋 Project package received — initiating Pipeline XR build engine...",
      level: "info",
    });

    await supabase.from("activity_logs").insert({
      event: "project_created",
      user_id: user.id,
      project_id: project.id,
      description: `Deployed ${derivedName} via Smart Drag & Drop`,
      metadata: { source: "zip", framework: detectedFramework || "static", fileCount },
    });

    await DeploymentEngine.startDeployment(deployment.id);

    return NextResponse.json({
      success: true,
      projectId: project.id,
      deploymentId: deployment.id,
      framework: detectedFramework || "static",
      fileCount,
    });
  } catch (err: unknown) {
    console.error("[Zip Deploy Error]:", err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Unexpected error during Drag & Drop deploy.",
      },
      { status: 500 }
    );
  }
}
