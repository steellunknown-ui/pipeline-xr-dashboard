import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import { downloadProjectZipBuffer } from "@/lib/project-source";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const supabase = await getSupabaseServer();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { data: project, error } = await supabase
      .from("projects")
      .select("id, name, zip_url, source_type")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .single();

    if (error || !project || !project.zip_url) {
      return NextResponse.json(
        { success: false, error: "Project archive not found" },
        { status: 404 }
      );
    }

    const zipBuffer = await downloadProjectZipBuffer(project.zip_url);
    const safeName =
      (project.name || "project").replace(/[^a-zA-Z0-9-_]/g, "-").replace(/-+/g, "-") || "project";

    return new Response(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${safeName}-patched.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to download patched archive",
      },
      { status: 500 }
    );
  }
}
