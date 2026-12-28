$ErrorActionPreference = "Stop"
python companion/test_grounding.py
python -m unittest companion/test_quality_report.py
$env:PYTHONPATH = "companion"
python -m unittest companion/test_runtime_check.py
pnpm typecheck
pnpm lint
pnpm test:core
pnpm test:media
pnpm build
pnpm budget:check
