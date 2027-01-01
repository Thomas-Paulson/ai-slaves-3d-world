# scripts

- `collect-activity.mjs` fetches real public GitHub activity (commits, open issues and open pull requests) for Thomas's repos from the GitHub API and writes `live/activity.json`. The `.github/workflows/github-activity.yml` workflow runs it on main every 15 minutes with the workflow token (`GITHUB_TOKEN`), then commits `live/activity.json`. Run it by hand with `node scripts/collect-activity.mjs`.
