# Production preflight image dependency

Execution DEPLOY-IMAGE-20261129-A, base d4547c63b62520eb8502ba978ae94fb18fd257de, branch codex/deploy-image-preflight-20261129. Coordinator owns Dockerfile and paired records. Independent read-only review DEPLOY-IMAGE-20261129-R1.

Ron explicitly approved the existing DeepSeek credential transfer on29November; encrypted repository secret DEEPSEEK_API_KEY was registered without logging its value. PR200 was retargeted to main and merged, including PR199's ancestor commits, as d4547c6. Both PRs are merged. Before deployment, inspection found the release preflight imports tools/production-compose-check.mjs inside the image but Dockerfile did not copy it. Main Offline CI46252793017 was cancelled before it could authorize deployment; the first production run only waited at its CI gate. Production remains on6226f2c.

Copy the validator into the production image. Acceptance: build the actual image and import both live-grader and composition preflight modules offline as UID1000; verify all bundled media; independent diff review; staged repository guard and exact-head CI. Preserve volumes, existing source and backups. Deployment authorization remains in force; no additional secret search or permission is needed. Issue158 preparation is preserved in its separate worktree.
