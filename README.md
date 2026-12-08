# Levykit CI Cost Check

[![Levykit CI Cost Check MCP connector – tool definition quality and endpoint health on Glama](https://glama.ai/mcp/connectors/io.github.levykit/ci-cost-check/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.levykit/ci-cost-check)

A GitHub Action for [Levykit CI Cost Check](https://github.com/levykit/ci-cost-check). It sends this repository's `.github/workflows/*.yml` files to the free checker and reports the findings.

The checker does not call GitHub and does not need a token from the workflow files. This action only reads the YAML in the checkout and posts it to a public HTTP endpoint.

The default endpoint is `https://gha-cost-checker.yuramelesh.workers.dev/v1/check/free`. That host is the current Worker. When the route changes, set the `endpoint` input. The product name and this URL live in `src/brand.ts` in the service repository (`BRAND_NAME`, `PRODUCT_NAME`, `PUBLIC_REPO_URL`, `PUBLIC_FREE_CHECK_URL`).

Free calls share a daily limit with the MCP tool, counted per IP. GitHub-hosted runners share egress addresses, so a busy day can use the quota. After that, the endpoint answers `402`. This action annotates that and exits successfully. Paid checks are `POST /v1/check` on the same host, $0.005 in USDC via x402.

## Usage

```yaml
permissions:
  contents: read
  pull-requests: write

jobs:
  cost:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: levykit/ci-cost-check@v1
        with:
          fail-on: high
```

`fail-on` is `none` (default), `warning`, or `high`. Findings are always annotations. On a pull request the action also comments, using `token` (default `github.token`).

Each request sends at most 10 workflow files. A repository with more files uses one free call per batch.

## MCP server

Agents can also call the Streamable HTTP MCP endpoint at `https://gha-cost-checker.yuramelesh.workers.dev/mcp`. It is listed in the official MCP Registry as `io.github.levykit/ci-cost-check`.

Tools:

- `check_workflow_costs` — report CI cost findings in workflow YAML you send (does not change the files)
- `fix_workflow_costs` — return the YAML with mechanical cost fixes applied
- `list_cost_rules` — list the 18 rules (free)
- `list_paid_tools` — list prices and endpoints (free)

The first 3 MCP calls per IP per UTC day are free, shared with this Action's `POST /v1/check/free` endpoint, then $0.005 in USDC on Base via x402. `list_cost_rules` and `list_paid_tools` are always free and do not use that quota. The old tool name `check_github_actions_cost` was removed; there is no alias.

## License

[MIT](LICENSE)
