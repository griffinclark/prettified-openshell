package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/ai-openshell/console/backend/pkg/apiutils"
	"github.com/ai-openshell/console/backend/pkg/live"
)

// eventsHeartbeat keeps the stream open through a proxy, and finds out about a
// browser that left without saying so.
const eventsHeartbeat = 20 * time.Second

// SnapshotFeed is where the live picture comes from; live.Hub is one.
type SnapshotFeed interface {
	Subscribe(ctx context.Context) <-chan live.Snapshot
}

// EventsHandler streams what changes on the gateway to the browser.
type EventsHandler struct {
	feed SnapshotFeed
}

func NewEventsHandler(feed SnapshotFeed) *EventsHandler {
	return &EventsHandler{feed: feed}
}

// Stream sends a snapshot event for each change until the browser leaves.
func (h *EventsHandler) Stream(w http.ResponseWriter, r *http.Request) {
	if _, ok := w.(http.Flusher); !ok {
		apiutils.WriteError(w, http.StatusInternalServerError, apiutils.Internal, "streaming is unavailable")
		return
	}
	snapshots := h.feed.Subscribe(r.Context())

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("X-Accel-Buffering", "no")
	writer := sandboxLogWriter{response: w}
	if writer.write(": connected\n\n") != nil {
		return
	}

	heartbeat := time.NewTicker(eventsHeartbeat)
	defer heartbeat.Stop()
	for {
		frame := ": still here\n\n"
		select {
		case <-r.Context().Done():
			return
		case <-heartbeat.C:
		case snapshot, open := <-snapshots:
			if !open {
				return
			}
			data, err := json.Marshal(snapshot)
			if err != nil {
				slog.Error("a snapshot could not be written", "error", err)
				continue
			}
			frame = fmt.Sprintf("event: snapshot\ndata: %s\n\n", data)
		}
		if writer.write(frame) != nil {
			return
		}
	}
}
