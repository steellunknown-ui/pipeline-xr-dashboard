const PAT = () => process.env.GITHUB_PAT;

async function githubFetch(token: string, url: string, options: RequestInit = {}): Promise<Response> {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    ...(options.headers as Record<string, string> || {}),
  };
  const res = await fetch(url, { ...options, headers });
  if ((res.status === 401 || res.status === 403) && PAT() && token !== PAT()) {
    return fetch(url, { ...options, headers: { ...headers, Authorization: `Bearer ${PAT()}` } });
  }
  return res;
}

export async function getUserRepos(token: string) {
  const res = await githubFetch(token, "https://api.github.com/user/repos?sort=updated&per_page=100");
  if (!res.ok) throw new Error("Failed to fetch user repos");
  return res.json();
}

export async function getRepoDetails(token: string, owner: string, repo: string) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}`);
  if (!res.ok) throw new Error("Failed to fetch repo details");
  return res.json();
}

export async function getRepoTree(token: string, owner: string, repo: string, ref: string = "HEAD") {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/trees/${ref}?recursive=1`);
  if (!res.ok) throw new Error("Failed to fetch repo tree");
  return res.json();
}

export async function getFileContent(
  token: string,
  owner: string,
  repo: string,
  path: string,
  ref?: string
) {
  const refQ = ref ? `?ref=${encodeURIComponent(ref)}` : "";
  const res = await githubFetch(
    token,
    `https://api.github.com/repos/${owner}/${repo}/contents/${path}${refQ}`
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch file content: ${path} (Status ${res.status}) - ${text}`);
  }
  return res.json();
}

export async function getLatestCommitSha(token: string, owner: string, repo: string, branch: string = "main") {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${branch}`);
  if (!res.ok) throw new Error(`Failed to get ref for branch ${branch}`);
  const data = await res.json();
  return data.object.sha;
}

export async function getCommitDetails(token: string, owner: string, repo: string, commitSha: string) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/commits/${commitSha}`);
  if (!res.ok) throw new Error("Failed to get commit details");
  return res.json();
}

export async function createBlob(token: string, owner: string, repo: string, content: string) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/blobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: Buffer.from(content).toString("base64"), encoding: "base64" }),
  });
  if (!res.ok) throw new Error("Failed to create blob");
  return (await res.json()).sha;
}

export async function createTree(token: string, owner: string, repo: string, baseTreeSha: string, path: string, blobSha: string) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/trees`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ base_tree: baseTreeSha, tree: [{ path, mode: "100644", type: "blob", sha: blobSha }] }),
  });
  if (!res.ok) throw new Error("Failed to create tree");
  return (await res.json()).sha;
}

export async function createCommit(token: string, owner: string, repo: string, message: string, treeSha: string, parentSha: string) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/commits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, tree: treeSha, parents: [parentSha] }),
  });
  if (!res.ok) throw new Error("Failed to create commit");
  return (await res.json()).sha;
}

export async function updateBranchRef(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  commitSha: string,
  force = false
) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${branch}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sha: commitSha, force }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    if (res.status === 422 || res.status === 409) {
      throw new Error(`FAST_FORWARD_CONFLICT: Branch '${branch}' received newer commits. Pull/merge required (${errText})`);
    }
    throw new Error(`Failed to update branch ref (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function createBranch(token: string, owner: string, repo: string, branchName: string, commitSha: string) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/git/refs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: commitSha }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Failed to create branch (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function createPullRequest(token: string, owner: string, repo: string, title: string, body: string, head: string, base: string = "main") {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/pulls`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, body, head, base }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Failed to create pull request (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function mergePullRequest(
  token: string,
  owner: string,
  repo: string,
  pullNumber: number,
  commitTitle?: string,
  mergeMethod: "merge" | "squash" | "rebase" = "squash"
) {
  const res = await githubFetch(token, `https://api.github.com/repos/${owner}/${repo}/pulls/${pullNumber}/merge`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      commit_title: commitTitle || `fix: merge verified AI patch (#${pullNumber})`,
      merge_method: mergeMethod,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Failed to merge PR #${pullNumber} (${res.status}): ${errText}`);
  }
  return res.json();
}
