# Development

How to run the dashboard from a checkout, test it, and find your way around the code. To run a released dashboard instead, on your machine or on a cluster, see [Install](install.md).

## Prerequisites

- Go 1.26.7 or newer (`backend/go.mod`), Node 22.
- Docker with Compose, `jq`, `openssl` and `curl`: the local gateway and the compat suite run in Docker, which also builds the image.
- For `make lint`, [golangci-lint](https://github.com/golangci/golangci-lint) v2 built with Go 1.26.7 or newer; an older build stops before it lints. CI runs v2.12.2.

## Run it locally

This runs the dashboard from your checkout, with hot reload, against a gateway the stack starts for you. To use a released dashboard with the gateway OpenShell installed on your machine, see [Run it on your machine](install-local.md) instead.

```sh
make setup      # once: the frontend and Go dependencies
make gateway    # the OpenShell release this branch pins, in Docker
make dev        # the UI on http://localhost:3000 and the BFF on port 8080
```

Open `http://localhost:3000` and choose **Continue as developer**. Sign-in is off: you are `dev-user`, a platform admin, and the BFF forwards no token. The UI reloads on a change; restart `make dev` after a Go change. `make dev` also tells the BFF the default image of the local gateway (`DEFAULT_SANDBOX_IMAGE`), which Create sandbox shows; with a gateway of your own (`OPENSHELL_GATEWAY_URL`) it tells it nothing, and you set the variable yourself.

With sign-in, in place of the last two:

```sh
make dev-full   # also Keycloak, with the realm of deploy/keycloak/, and the auth proxy
```

Open `http://localhost:4180`, not the port 3000 the dev server prints. The command prints the password of `admin1`, a platform admin, and `user1`, and the subject by which `admin1` adds `user1` to a workspace under **Members**; `scripts/dev-env.sh status` prints them again. The first run pulls Keycloak and builds the auth proxy; the first sandbox pulls a 4 GB image.

- **Stop.** Ctrl-C, then `make dev-down`. `make dev-reset` also deletes the gateway's data; run it before you delete the checkout.
- **Logs.** `make dev-logs` follows the gateway and Keycloak.
- **Docker.** The gateway runs on the daemon `docker` talks to (`docker context ls`). Tested on colima on macOS only; there, keep the checkout under your home directory.
- **The Docker driver.** From OpenShell 0.1.13 the gateway image ships no compute driver, so `make gateway` and `make compat` build the pinned image with the 0.1.12 image's Docker driver added ([Compatibility](compatibility.md#how-it-is-tested)).
- **No gateway at all.** `make dev-mock` serves the UI from fixtures, with no BFF or gateway running; `make dev-mock-empty` is a gateway nobody has used yet. See [The mock API](mock-api.md).
- **A gateway of your own.** For `make dev`, skip `make gateway` and export its address and certificates first ([Connecting to a gateway outside the chart](configuration.md#connecting-to-a-gateway-outside-the-chart)).

## Make targets

| Target | What it does |
|---|---|
| `make setup` | `npm install` in `frontend/`, `go mod download` in `backend/` |
| `make gateway`, `dev`, `dev-full`, `dev-logs`, `dev-down`, `dev-reset` | [Run it locally](#run-it-locally) |
| `make dev-mock`, `dev-mock-empty` | The UI alone, on [the mock API](mock-api.md) |
| `make test` | `go test ./...` and Jest |
| `make lint` | ESLint, the Prettier check and golangci-lint |
| `make typecheck`, `make format` | `tsc --noEmit`; Prettier, writing the files |
| `make build` | The container image, with `docker build` |
| `make mac` | [The Mac app](#the-mac-app), into `mac/build/` |
| `make mac-install` | The same, into `~/Applications`, and opens it |
| `make compat` | [The compat suite](#the-compat-suite) |
| `make starters` | [The agent starter check](agent-starters.md#how-a-starter-is-checked), against the gateway `make gateway` started |
| `make helm-lint`, `helm-test`, `helm-docs` | [The Helm chart](#the-helm-chart) |

## Tests

- **Unit tests.** `make test` runs the Go tests in `backend/` and Jest in `frontend/`.
- **UI tests with stubbed API responses.** In `frontend/`, run `npm start` in one terminal, then `npm run e2e` (or `npm run e2e:open`) in another. [`frontend/cypress/README.md`](../frontend/cypress/README.md) has the details.
- **Release and CI tooling.** `node --test "scripts/**/*.test.mjs"` and `python3 -m unittest discover -s deploy/ci/upstream`.

## The compat suite

The compatibility suite, `compat` for short, is `backend/test/compat`: Go tests that drive the BFF's REST API against a real gateway. It has the build tag `compat`, so `go test ./...` does not run it.

```sh
make compat                            # against the gateway this branch pins
OPENSHELL_VERSION=0.1.2 make compat    # against another gateway release, by its tag
```

`make compat` starts a gateway of its own, on port 8080, builds the BFF, runs the suite and removes the gateway and its data.

A unit test with a stand-in for the SDK cannot see a gateway that reads a request differently, so the suite runs against the pinned gateway on every pull request ([How it is tested](compatibility.md#how-it-is-tested)).

## The agent starter check

`make starters` runs each agent starter end to end against the gateway `make gateway` started: its profile, provider and template, a sandbox, and one prompt against a stand-in model. Run it when you change a starter ([Agent starters](agent-starters.md#how-a-starter-is-checked)).

## The Mac app

`make mac` builds `mac/build/Better OpenShell.app` for this Mac. It needs macOS 13 or newer, Xcode's command line tools, Go and Node. `mac/build.sh` signs it with your Apple Development certificate if you have one, else for this Mac only.

- `make mac-install` builds it, puts it in `~/Applications` and opens it. `INSTALL_DIR` names another folder. It changes nothing while the app is open: quit the app first, which ends its open shells. A build with another `BUNDLE_ID` needs an `INSTALL_DIR` of its own.
- Quit an app that runs from `mac/build/` before you build it again.
- `cd mac && swift test` runs its tests, and `mac/install.test.sh` those of the installer. The rules about what an alert says are in `backend/pkg/live/` and tested there.
- To try a change beside the app you use, build a second one with permissions of its own: `BUNDLE_ID=example.better-openshell-ui.test OUT="$PWD/mac/build/test" mac/build.sh`. Keep it out of `/tmp`: macOS refuses alerts to an app there.
- What it does about alerts is in the system's log: `log stream --level info --predicate 'category == "alerts"'`.

## Building the image

```sh
make build
docker run --rm -p 8080:8080 \
  -e OPENSHELL_GATEWAY_URL=https://gateway.example.com:17670 \
  -e AUTH_DISABLED=true \
  console:latest
```

A gateway with a private CA or a client certificate also needs the files mounted and the [TLS](configuration.md#tls) variables set. This build passes no build arguments, so the image's `gateway.line` and `sdk` labels are empty and **Help → About** shows no commit. The compatibility notice still works: the release line is compiled into the BFF.

## The Helm chart

- `make helm-lint` lints and renders the chart with its defaults and with each `ci/values-*.yaml` on its own.
- `make helm-test` runs the chart's unit tests. It needs the [helm-unittest](https://github.com/helm-unittest/helm-unittest) plugin.
- `make helm-docs` regenerates the chart's `README.md` from `README.md.gotmpl` and the `# --` comments in `values.yaml`, with helm-docs 1.14.2 run through mise (`mise.toml`). Do not edit the generated file: CI fails when it differs from what helm-docs writes.

## Layout

```
frontend/            React, TypeScript, PatternFly 6
  src/app/           shell: App.tsx, routes (AuthenticatedRoutes.tsx, AppRoutes.tsx), layout, session
  src/frame/         the agents, their requests, the shells and their stylesheet (ADR 0006)
  src/pages/         one file per page
  src/components/    shared components
  src/api/           REST client (client.ts), React Query hooks, queryKeys.ts
  src/hooks/         shared UI hooks
  src/i18n/          UI text: useI18n and the English catalogs
  src/types/         TypeScript types of the API
  src/utils/         formatters and helpers
  cypress/           UI tests with stubbed API responses
backend/             Go BFF
  cmd/server/        entry point: flags, gateway clients, HTTP server
  pkg/server/        wiring and routes (app.go)
  pkg/handlers/      REST handlers, one struct per resource
  pkg/services/      the interfaces the handlers depend on
  pkg/models/        response types, converters and request builders
  pkg/clients/       per-request token forwarding and the three direct gRPC calls
  pkg/auth/          takes the bearer from the request
  pkg/apiutils/      shared HTTP helpers
  pkg/live/          follows the gateway: the stream of events and the alerts (ADR 0006)
  pkg/desktop/       what the Mac app needs of its server: the window's session, the pipe, the CLI's gateways
  pkg/reconnect/     how soon a lost gateway is tried again
  test/compat/       the compat suite
mac/                 the Mac app: Swift sources, tests, build.sh
deploy/              Dockerfile, Helm chart (helm/), Keycloak realm (keycloak/), local stack (dev/), compat stack and gateway pins (ci/)
scripts/             release and CI tooling, dev-env.sh (the local stack)
images/              a sandbox image (claude-code/)
tasks/, mise.toml    the helm-docs task `make helm-docs` runs
.github/workflows/   CI (ci.yml), releases (publish.yml), Follow upstream (follow-upstream.yml)
docs/                these documents and the ADRs (adrs/)
```

The conventions for each part are in `.claude/rules/`: [`react.md`](../.claude/rules/react.md), [`bff-go.md`](../.claude/rules/bff-go.md), [`openshell-api.md`](../.claude/rules/openshell-api.md) and [`security.md`](../.claude/rules/security.md). UI text is covered in [`frontend/src/i18n/README.md`](../frontend/src/i18n/README.md).

A [feature flag](configuration.md#feature-flags) reaches the UI in `GET /api/v1/auth/config`. `useFeatureFlags()` in `frontend/src/api/auth.ts` returns the flags, each as on until that answer has arrived. A navigation entry names its flag (`featureKey`, in `navEntries` in `frontend/src/app/AppLayout.tsx`); a tab or an action asks the hook:

```tsx
const features = useFeatureFlags();
{features.terminal && <Tab eventKey="terminal" title={<TabTitleText>Terminal</TabTitleText>} />}
```

## Branches and the pinned OpenShell release

A branch is built on one OpenShell release, which `deploy/ci/gateway-pins.json` names: `main` on a stable release, a bump branch (`bump/openshell-X.Y.Z`) on the release it moves to. Which branch a change goes to is in [CONTRIBUTING.md](../CONTRIBUTING.md#where-a-pull-request-goes), and how the pinned release moves is in [`deploy/ci/upstream/README.md`](../deploy/ci/upstream/README.md).
