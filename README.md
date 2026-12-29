# Prettified Openshell

A web console for running and supervising AI agent sandboxes on [OpenShell](https://github.com/ai-openshell/openshell), with a user interface that is being redesigned.

It starts from the [OpenShell console](https://github.com/ai-openshell/console) and keeps its Go backend. The work here is on the React frontend. This is an independent project. It is not affiliated with or endorsed by the OpenShell project, and OpenShell's name and logo belong to their owners.

**Status:** early. The interface is still close to the original.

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

Sign-in is off in both modes, so anyone who can reach the console is an administrator of its gateway. Both listen on this machine only.

[docs/development.md](docs/development.md) covers tests and the layout of the code. [docs/upstream-readme.md](docs/upstream-readme.md) is the original README, with install and configuration steps.

## License

[Apache License 2.0](LICENSE). [UPSTREAM.md](UPSTREAM.md) records where the code came from and what changed at import.
