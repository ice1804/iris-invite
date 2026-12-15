@echo off
cd /d d:\ice\iris
echo === GIT INIT ===
if not exist .git (
  git init -b main
)
echo === GH REPO ===
gh repo view vieng1804/iris-invite >nul 2>&1
if errorlevel 1 (
  echo Creating repo iris-invite...
  gh repo create iris-invite --public --source=. --remote=origin --description "Iris invitation site"
) else (
  echo Repo exists.
  git remote remove origin 2>nul
  git remote add origin https://github.com/vieng1804/iris-invite.git
)
echo === COMMIT ===
git add -A
git status
git commit -m "Deploy Iris invitation site with InfinityFree heal and GitHub Pages"
echo === PUSH ===
git branch -M main
git push -u origin main
echo === SECRETS ===
gh secret set FTP_USER -b"if0_43670119" -R vieng1804/iris-invite
gh secret set FTP_PASS -b"Ice18041993" -R vieng1804/iris-invite
echo === PAGES ===
gh api repos/vieng1804/iris-invite/pages -X POST -f build_type=legacy -f source[branch]=main -f source[path]=/ 2>pages_out.txt
type pages_out.txt
echo === WORKFLOW ===
gh workflow run keep-alive.yml -R vieng1804/iris-invite
echo === DONE ===
git remote -v
gh api repos/vieng1804/iris-invite/pages 2>pages_get.txt
type pages_get.txt
pause
