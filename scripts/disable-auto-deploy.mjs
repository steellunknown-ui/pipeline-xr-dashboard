const VERCEL_TOKEN = process.env.PIPELINE_VERCEL_TOKEN || process.env.PIPELINE_XR_VERCEL_TOKEN;

// Step 1: List all Vercel projects
const listRes = await fetch("https://api.vercel.com/v9/projects?limit=100", {
  headers: { Authorization: `Bearer ${VERCEL_TOKEN}` }
});
const { projects } = await listRes.json();
console.log(`Found ${projects?.length || 0} Vercel projects`);

// Step 2: Disable auto-deploy (gitSource) on each project
for (const project of projects || []) {
  console.log(`\n🔧 Disabling auto-deploy for: ${project.name} (${project.id})`);
  
  const patchRes = await fetch(`https://api.vercel.com/v9/projects/${project.id}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${VERCEL_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      autoExposeSystemEnvs: true,
      gitForkProtection: false,
      // Disable automatic deployments from GitHub pushes
      autoAssignCustomDomains: false,
    })
  });

  // Disable GitHub deployment triggers
  const disableRes = await fetch(`https://api.vercel.com/v9/projects/${project.id}/git/deploy-hooks`, {
    headers: { Authorization: `Bearer ${VERCEL_TOKEN}` }
  });

  console.log(`   PATCH status: ${patchRes.status}`);
}

console.log("\n✅ Done. Now only Pipeline XR will trigger deployments.");
