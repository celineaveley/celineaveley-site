# celineaveley.com

Edit `src/index.html` (the whole site lives in this one file). Then run:

```
npm install
npx playwright install chromium
npm run build
```

The build renders every page and writes real HTML for each URL (`/ai-workflows/`, `/work/scale-my-clinic/` and so on), plus `sitemap.xml`, `robots.txt`, `llms.txt` and `404.html`. Commit the output and push to `main`; Cloudflare deploys it.

The GitHub Action in `.github/workflows/build.yml` runs the same build automatically whenever `src/` or `scripts/` changes on `main`, so the generated pages never go stale.
