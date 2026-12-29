# Prettified Openshell

A Mac app and web console for running and supervising AI agents in [OpenShell](https://github.com/ai-openshell/openshell) sandboxes.

- See every agent in one list, and which of them wait for you.
- Allow or deny what an agent asks for, with its reason, the exact calls and the program in front of you.
- Tell an agent why you denied it. It reads the answer and can ask for something better.
- Open shells into sandboxes, and on your Mac, in a dock below every page.
- Get a Mac notification that says which agent asks, why, and where it runs. You can deny from it. Allowing takes the window.

It starts from the [OpenShell console](https://github.com/ai-openshell/console) and builds on its Go backend and React pages. This is an independent project. It is not affiliated with or endorsed by the OpenShell project, and OpenShell's name and logo belong to their owners.

**Status:** early. The Mac app is built from source; there is no download yet.

## Run the Mac app

You need macOS 13 or newer, Xcode's command line tools, Go 1.26.7 or newer, Node 22 or newer, and an OpenShell `0.1.x` gateway that the `openshell` command line is connected to (`openshell status`).

```sh
make setup
make mac-install
```

This builds the app, puts it in `~/Applications` and opens it. Run it again to update the app; it asks you to quit the app first.

The app uses the gateway the command line has selected. To change it, run `openshell gateway select`, then quit and reopen the app.

macOS asks twice, once each: whether the app may send notifications, and, when you first use the shell for this Mac, whether it may read your files. Closing the window leaves the app in the menu bar, where it keeps alerting. Quit it there.

Agents ask for access when the gateway lets them:

```sh
openshell settings set --global --key agent_policy_proposals_enabled --value true
```

## Run it with live reload

You need Go 1.26.7 or newer and Node 22 or newer.

```sh
make setup
```

With sample data and no gateway:

```sh
make dev-mock
```

Against an OpenShell `0.1.x` gateway that you can reach without TLS, such as a port-forward on port 8090:

```sh
make -j2 dev-backend dev-frontend PORT=8081 BFF_URL=http://127.0.0.1:8081 OPENSHELL_GATEWAY_URL=http://127.0.0.1:8090
```

Then open <http://localhost:3000>. Changes under `frontend/src` appear without a restart. Restart the command after changing Go code.

Sign-in is off in both modes, so anyone who can reach the console is an administrator of its gateway. Both listen on this machine only, and refuse requests that other web sites make through your browser.

[docs/development.md](docs/development.md) covers tests and the layout of the code. [docs/upstream-readme.md](docs/upstream-readme.md) is the original README, with install and configuration steps.

## License

[Apache License 2.0](LICENSE). [UPSTREAM.md](UPSTREAM.md) records where the code came from and what changed at import.
