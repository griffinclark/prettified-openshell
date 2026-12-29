// Package reconnect makes gRPC connections come back soon after the gateway
// does.
//
// gRPC waits longer after each failed try, up to two minutes. For somebody who
// has just restarted the gateway, or woken the Mac, that is an app that stays
// broken for no reason they can see. The SDK takes no other setting, so this
// changes gRPC's own default. gRPC copies the default when it is initialized,
// so this package has to come first: it imports nothing of gRPC but the
// default itself, and Go initializes packages that are ready in the order of
// their import paths (this one's sorts before google.golang.org).
//
// Import it for its effect.
package reconnect

import (
	"time"

	"google.golang.org/grpc/backoff"
)

func init() {
	backoff.DefaultConfig.MaxDelay = 5 * time.Second
}
