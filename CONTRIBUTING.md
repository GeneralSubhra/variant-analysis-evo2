# Contributing to GenomixAI

Thanks for your interest. Bug reports, fixes, documentation and new evidence sources are all welcome. The [roadmap](README.md#roadmap) lists the work that would help most.

## Run it locally

The fastest way needs only Docker and a Gemini API key:

```bash
cp backend/.env.example backend/.env      # set GOOGLE_API_KEY
docker compose --env-file backend/.env up --build
```

Open http://localhost:3000. Without `EVO2_ENDPOINT` the agent still runs and reports the Evo2 step as unavailable, so you can work on everything except Evo2 scoring without a GPU. To set up Evo2 on Modal, or to run the services without Docker, follow [Getting Started](README.md#getting-started).

## Before you open a pull request

- **Backend:** run the tests. The offline tests mock every HTTP call and need no network, API key or GPU; CI runs them on every pull request. The remaining agent tests call the live Ensembl, ClinVar and AlphaFold services, so they need a network connection but no API key.

  ```bash
  cd backend
  python -m pytest test_agent_tools_offline.py -q   # offline, runs in CI
  python -m pytest -q                               # everything, incl. live services
  ```

- **Frontend:** run `npm run typecheck` in `frontend/` and make sure your change adds no new errors.
- Keep each pull request to one change, and say in the description how you tested it.
- If you change behaviour that the README describes, update the README in the same pull request.

## Reporting a bug

Open an issue with the variant you used (chromosome, position, alternative base, genome build), what you expected and what happened. If the report came from the agent, paste the "Agent tool calls" section; it shows which source returned what.

## Scope

GenomixAI is a research prototype and makes no clinical claims. Changes that present its output as diagnostic advice will not be merged.

## License

By contributing you agree that your contribution is licensed under the [Apache License 2.0](LICENSE).
