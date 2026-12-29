# ADR 0006: An app for one person's machine: agents, shells and alerts

**Status:** Accepted
**Date:** 2026-12-28

## Context

Most people run OpenShell on their own machine, beside a terminal. There, three things matter that a dashboard for a team does not give: seeing at a glance which agent waits, answering it without hunting for the right page, and hearing about it while the window is closed. An alert has to say which agent asks, why, and where it runs.

This decision narrows ADRs 0002, 0003 and 0004 for that case. Behind an auth proxy, on a cluster, they hold as written.

## Decisions

1. **The UI shows agents first.** The home of the app is a list of agents beside the one that is selected: what it asks for, what it did, its files, its access and its setup. An agent is a sandbox by another name, not a new object: every page reads and writes the gateway's sandboxes, and the API's bodies keep the gateway's words. Other names change on the page only (a provider is a connection, a provider profile a connection type), and the page says what the command line calls them.
2. **The frame has a stylesheet of its own.** `frontend/src/frame/frame.css` holds the window, the list, the details and the dock, and retunes PatternFly's palette so that the pages made of its components match. The app is dark. Classes start with `os-`. Pages outside the frame stay PatternFly only.
3. **With sign-in off, the BFF guards itself.** It acts with its owner's access for whoever reaches it, and any web page in the owner's browser can reach `127.0.0.1`. So it answers to the names of this machine and those in `ALLOWED_HOSTS` only, and refuses a change that comes from another origin.
4. **With sign-in off, the BFF follows the gateway.** It keeps one picture of the sandboxes and the requests that wait, in memory, while somebody looks at it, and streams it to the pages as server-sent events (`GET /api/v1/events`). The picture says when to read again and what to count. What a page shows, and what an answer refers to, still comes from the API. Behind an auth proxy there is no stream: the BFF has no identity at the gateway while no request is open.
5. **The Mac app is a window around the same pages.** It starts the BFF as a child process with `-desktop`: on port 17680 of `127.0.0.1`, or on a free one if that is taken, for a gateway the `openshell` command line knows. The port stays the same because what the window remembers belongs to its address. One code, good once, opens the window's session; everything else gets a `401`. App and BFF talk over the child's standard input and output, one JSON object per line, and the BFF ends when its input closes.
6. **An alert can deny and never allow.** What an alert shows is short, and part of it is written by the agent. Allowing needs the whole request, so it happens in the window. The pipe has no message for it.
7. **A shell on the Mac is off until its user turns it on,** in a dialog of the app that a page can ask for and not answer. It exists in the Mac app only, and turning it off ends the shells that run. Nothing an agent wrote is typed into it.

## Limits

- The Mac app cannot use a gateway that signs people in.
- An agent's name is read from the sandbox's `agent` label, its command or its image. Whoever makes a sandbox can write anything there, so an alert always names the sandbox too.
- The app is built from source and signed for the machine that builds it. It is not notarized.

## Alternatives

- *Browser notifications.* They need a page that stays open, and cannot take an answer in words.
- *Electron or Tauri.* Another runtime and another update to follow, for one window. The system's own web view and notifications do it in a few small files.
- *Allow in the alert.* Fast, and wrong the one time it matters.
- *Following the gateway from each page.* One stream per page and per sandbox, and nothing to alert from while the window is closed.
