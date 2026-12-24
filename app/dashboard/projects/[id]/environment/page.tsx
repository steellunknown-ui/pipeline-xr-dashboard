import { redirect } from "next/navigation";
import { getProjectById } from "@/app/dashboard/actions/projects";
import { EnvironmentVariablesPanel } from "@/components/deployment/EnvironmentVariablesPanel";
import { DeployButton } from "@/components/deployment/DeployButton";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default async function ProjectEnvironmentPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const result = await getProjectById(resolvedParams.id);

  if (!result.success || !result.data) {
    redirect("/dashboard/projects");
  }

  const project = result.data;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <Link href={`/dashboard/projects/${project.id}`}>
            <Button variant="ghost" size="icon">
              <ChevronLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Environment Variables</h1>
            <p className="text-muted-foreground mt-1">
              Manage environment variables and secrets for {project.name}
            </p>
          </div>
        </div>
        <DeployButton
          projectId={project.id}
          defaultBranch={project.auto_deploy_branch || project.github_default_branch || "main"}
        />
      </div>

      <EnvironmentVariablesPanel projectId={project.id} />
    </div>
  );
}
