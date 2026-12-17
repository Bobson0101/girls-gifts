@echo off
cd /d "%~dp0"
if not exist wrangler.jsonc (
 echo Copy wrangler.example.jsonc to wrangler.jsonc and set your D1 database ID first.
 goto end
)
call npm install || goto end
call npm test || goto end
call node_modules\.bin\wrangler.cmd deploy --dry-run || goto end
echo SETUP PASS - NOT DEPLOYED
:end
pause
