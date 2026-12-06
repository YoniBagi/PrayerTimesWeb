#!/bin/bash
set -e

echo "🔨 Building project..."
npm run build

# vite build places output in docs/ (via build.outDir in vite.config.ts).
# Copy index.html to 404.html so deep-links work on GitHub Pages.
cp docs/index.html docs/404.html

echo "🚀 Committing and pushing to GitHub..."
git add .
git commit -m "Deploy latest version to GitHub Pages"
git push

echo "✅ Done! Website will be updated shortly."
