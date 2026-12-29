package reconnect_test

import (
	"context"
	"errors"
	"net"
	"testing"
	"testing/synctest"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"

	_ "github.com/ai-openshell/console/backend/pkg/reconnect"
)

// This is a connection as the SDK makes it: with the defaults, since the SDK
// takes no others. It breaks if this package no longer comes before gRPC reads
// them. The test has a package of its own, since its imports would otherwise put
// gRPC first.
func TestAConnectionNeverWaitsLongToTryAgain(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		tries := make(chan time.Time, 1000)
		conn, err := grpc.NewClient("passthrough:///gateway",
			grpc.WithTransportCredentials(insecure.NewCredentials()),
			grpc.WithContextDialer(func(context.Context, string) (net.Conn, error) {
				tries <- time.Now()
				return nil, errors.New("down")
			}))
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close() //nolint:errcheck // the test is over
		// A connection that failed tries again only when it is asked to.
		for range 600 {
			conn.Connect()
			time.Sleep(time.Second)
		}
		last := <-tries
		count := 1
		for len(tries) > 0 {
			next := <-tries
			if waited := next.Sub(last); waited > 8*time.Second {
				t.Fatalf("waited %v to try again", waited)
			}
			last = next
			count++
		}
		if count < 80 {
			t.Errorf("%d tries in 10 minutes", count)
		}
	})
}
