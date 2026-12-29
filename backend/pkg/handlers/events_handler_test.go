package handlers

import (
	"bufio"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ai-openshell/console/backend/pkg/live"
)

type fixedFeed struct {
	snapshots chan live.Snapshot
	ended     chan struct{}
}

func (f fixedFeed) Subscribe(ctx context.Context) <-chan live.Snapshot {
	context.AfterFunc(ctx, func() { close(f.ended) })
	return f.snapshots
}

func TestEvents(t *testing.T) {
	feed := fixedFeed{snapshots: make(chan live.Snapshot, 1), ended: make(chan struct{})}
	server := httptest.NewServer(http.HandlerFunc(NewEventsHandler(feed).Stream))
	defer server.Close()

	ctx, cancel := context.WithCancel(t.Context())
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL, http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	res, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	if got := res.Header.Get("Content-Type"); got != "text/event-stream" {
		t.Errorf("Content-Type = %q", got)
	}

	feed.snapshots <- live.Snapshot{Connected: true, Requests: []live.Request{{ID: "c1", Reason: "one\ntwo"}}}
	lines := bufio.NewScanner(res.Body)
	var data string
	for lines.Scan() {
		if after, found := strings.CutPrefix(lines.Text(), "data: "); found {
			data = after
			break
		}
	}
	if !strings.Contains(data, `"id":"c1"`) || !strings.Contains(data, `"connected":true`) {
		t.Errorf("data = %q", data)
	}

	cancel()
	select {
	case <-feed.ended:
	case <-time.After(5 * time.Second):
		t.Error("still subscribed after the browser left")
	}
}
