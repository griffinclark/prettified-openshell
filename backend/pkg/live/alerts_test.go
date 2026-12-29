package live

import (
	"fmt"
	"reflect"
	"testing"
	"time"
)

var start = time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)

func reasoned(id, sandbox, agent, host string) Request {
	return Request{ID: id, Workspace: "default", Sandbox: sandbox, Agent: agent, Host: host, Port: 443, Program: "npm", Reason: "Install is-odd.", Hits: 1}
}

func snapshotOf(requests ...Request) Snapshot {
	return Snapshot{Connected: true, Requests: requests}
}

func only[T Event](events []Event) []T {
	var out []T
	for _, event := range events {
		if e, ok := event.(T); ok {
			out = append(out, e)
		}
	}
	return out
}

// running is an alerter that has seen an empty gateway, so that what follows
// is news and not what was already waiting at the start.
func running(place string) *Alerter {
	a := NewAlerter(place)
	a.Observe(start, snapshotOf())
	return a
}

func TestAlerter_OneRequestSaysWhoWhatWhereAndWhy(t *testing.T) {
	alerts := only[Alert](running("This Mac").Observe(start, snapshotOf(reasoned("r1", "fix-login", "Claude Code", "registry.npmjs.org"))))
	want := []Alert{{
		Type: "alert", ID: "default/fix-login", Workspace: "default", Sandbox: "fix-login", RequestID: "r1", CanReply: true, Count: 1, Sound: true,
		Title: "Claude Code Wants registry.npmjs.org",
		Body:  "This Mac, sandbox fix-login. Agent says: “Install is-odd.” Program: npm.",
	}}
	if !reflect.DeepEqual(alerts, want) {
		t.Errorf("alerts =\n%+v\nwant\n%+v", alerts, want)
	}
}

func TestAlerter_WithoutAReason(t *testing.T) {
	a := running("staging")
	request := Request{ID: "r1", Workspace: "default", Sandbox: "fix-login", Agent: "Codex", Host: "db.internal", Port: 5432, Program: "psql", Hits: 3, Caution: "Port 5432 is a well-known database port."}

	// The agent often follows up with a request of its own, and a reason.
	if got := only[Alert](a.Observe(start, snapshotOf(request))); len(got) != 0 {
		t.Fatalf("alerted at once: %+v", got)
	}
	if wake := a.NextWake(); !wake.Equal(start.Add(holdBack)) {
		t.Errorf("NextWake = %v, want %v", wake, start.Add(holdBack))
	}
	got := only[Alert](a.Observe(start.Add(holdBack), snapshotOf(request)))
	if len(got) != 1 {
		t.Fatalf("after the wait: %d alerts, want 1", len(got))
	}
	if got[0].Title != "Codex Wants db.internal:5432" ||
		got[0].Body != "staging, sandbox fix-login. No reason given. psql was blocked 3 times. Look closer: Port 5432 is a well-known database port." {
		t.Errorf("alert = %q / %q", got[0].Title, got[0].Body)
	}
	if got[0].CanReply {
		t.Error("offers a reply that nobody reads")
	}
	if wake := a.NextWake(); !wake.IsZero() {
		t.Errorf("NextWake = %v, want none", wake)
	}
}

func TestAlerter_SeveralFromOneAgentAreOneAlert(t *testing.T) {
	a := running("This Mac")
	first := reasoned("r1", "fix-login", "Codex", "registry.npmjs.org")
	a.Observe(start, snapshotOf(first))
	second := reasoned("r2", "fix-login", "Codex", "github.com")
	got := only[Alert](a.Observe(start.Add(time.Second), snapshotOf(first, second)))
	if len(got) != 1 || got[0].ID != "default/fix-login" || got[0].Title != "Codex Has 2 Requests" ||
		got[0].Body != "This Mac, sandbox fix-login. registry.npmjs.org and github.com." || got[0].RequestID != "" || got[0].Sound {
		t.Fatalf("alerts = %+v", got)
	}
	if got[0].CanReply {
		t.Error("offers a reply that nobody reads")
	}
}

func TestAlerter_SaysNothingTwice(t *testing.T) {
	a := running("This Mac")
	request := reasoned("r1", "fix-login", "Codex", "registry.npmjs.org")
	a.Observe(start, snapshotOf(request))
	if got := a.Observe(start.Add(time.Second), snapshotOf(request)); len(got) != 0 {
		t.Errorf("the same picture again: %+v", got)
	}
}

func TestAlerter_AnAgentThatKeepsAskingIsQuiet(t *testing.T) {
	a := running("This Mac")
	for i := range 5 {
		request := reasoned(string(rune('a'+i)), "fix-login", "Codex", "registry.npmjs.org")
		got := only[Alert](a.Observe(start.Add(time.Duration(i)*10*time.Second), snapshotOf(request)))
		if len(got) != 1 || got[0].Sound != (i == 0) {
			t.Errorf("request %d: %+v, want a sound only for the first", i, got)
		}
	}
	got := only[Alert](a.Observe(start.Add(2*time.Minute), snapshotOf(reasoned("z", "fix-login", "Codex", "registry.npmjs.org"))))
	if len(got) != 1 || !got[0].Sound {
		t.Errorf("after a quiet minute: %+v, want a sound", got)
	}
}

func TestAlerter_AnsweredAnywhereDisappears(t *testing.T) {
	a := running("This Mac")
	a.Observe(start, snapshotOf(reasoned("r1", "fix-login", "Codex", "registry.npmjs.org")))
	got := only[Withdraw](a.Observe(start.Add(time.Second), snapshotOf()))
	if len(got) != 1 || got[0].ID != "default/fix-login" {
		t.Errorf("withdrawn = %+v", got)
	}
}

func TestAlerter_WhatWasWaitingAtTheStartIsOneAlert(t *testing.T) {
	a := NewAlerter("This Mac")
	waiting := snapshotOf(
		reasoned("r1", "fix-login", "Codex", "registry.npmjs.org"),
		reasoned("r2", "docs", "OpenCode", "github.com"),
		reasoned("r3", "docs", "OpenCode", "pypi.org"),
	)
	got := only[Alert](a.Observe(start, waiting))
	if len(got) != 1 || got[0].ID != summaryID || got[0].Title != "3 Requests Are Waiting" || got[0].Body != "This Mac. From Codex and OpenCode." {
		t.Fatalf("alerts = %+v", got)
	}
	if got := a.Observe(start.Add(time.Hour), waiting); len(got) != 0 {
		t.Errorf("later, nothing new: %+v", got)
	}
	if got := only[Withdraw](a.Observe(start.Add(time.Hour), snapshotOf())); len(got) != 1 || got[0].ID != summaryID {
		t.Errorf("all answered: withdrawn = %+v", got)
	}
}

func TestAlerter_LosingTheGatewayIsNotAnAnswer(t *testing.T) {
	a := running("This Mac")
	request := reasoned("r1", "fix-login", "Codex", "registry.npmjs.org")
	a.Observe(start, snapshotOf(request))
	got := a.Observe(start.Add(time.Second), Snapshot{Error: "OpenShell gateway is unreachable"})
	if withdrawn := only[Withdraw](got); len(withdrawn) != 0 {
		t.Errorf("withdrawn = %+v", withdrawn)
	}
	status := only[Status](got)
	if len(status) != 1 || status[0].Connected || status[0].Error != "OpenShell gateway is unreachable" {
		t.Errorf("status = %+v", status)
	}
	if again := only[Alert](a.Observe(start.Add(2*time.Second), snapshotOf(request))); len(again) != 0 {
		t.Errorf("alerted again on return: %+v", again)
	}
}

func TestAlerter_StatusListsEveryRequestAtOnce(t *testing.T) {
	a := running("This Mac")
	drafted := reasoned("r1", "fix-login", "Codex", "registry.npmjs.org")
	drafted.Reason = ""
	status := only[Status](a.Observe(start, snapshotOf(drafted)))
	want := []Status{{Type: "status", Connected: true, Place: "This Mac", Waiting: 1, Items: []Item{{
		Workspace: "default", Sandbox: "fix-login", RequestID: "r1", Title: "Codex Wants registry.npmjs.org", Detail: "This Mac, sandbox fix-login",
	}}}}
	if !reflect.DeepEqual(status, want) {
		t.Errorf("status =\n%+v\nwant\n%+v", status, want)
	}
}

func TestAlerter_StatusIsOldestFirstAndCountsRepeats(t *testing.T) {
	undated := reasoned("r0", "evals", "Goose", "pypi.org")
	newer := reasoned("r2", "fix-login", "Codex", "github.com")
	newer.Asked = 2000
	older := reasoned("r1", "docs", "OpenCode", "pypi.org")
	older.Asked, older.Hits = 1000, 3

	snapshot := snapshotOf(undated, newer, older)
	status := only[Status](running("This Mac").Observe(start, snapshot))
	items := status[len(status)-1].Items
	if items[0].RequestID != "r1" || items[1].RequestID != "r2" || items[2].RequestID != "r0" {
		t.Errorf("order = %+v, want r1, r2, r0", items)
	}
	if items[0].Detail != "This Mac, sandbox docs, 3 times" {
		t.Errorf("detail = %q", items[0].Detail)
	}
	if snapshot.Requests[0].ID != "r0" {
		t.Error("the snapshot itself was sorted, and the pages share it")
	}
}

// Without this the caller would come back for it again and again.
func TestAlerter_NothingIsDueWhileTheGatewayIsAway(t *testing.T) {
	a := running("This Mac")
	request := reasoned("r1", "fix-login", "Codex", "registry.npmjs.org")
	request.Reason = ""
	a.Observe(start, snapshotOf(request))
	away := Snapshot{Requests: []Request{request}}
	a.Observe(start.Add(time.Second), away)
	if wake := a.NextWake(); !wake.IsZero() {
		t.Errorf("NextWake = %v, want none", wake)
	}
	if got := only[Alert](a.Observe(start.Add(holdBack), snapshotOf(request))); len(got) != 1 {
		t.Errorf("back again: %+v, want the alert", got)
	}
}

// An agent can ask for a new site each time.
func TestAlerter_ManySitesMakeOneSoundAMinute(t *testing.T) {
	a := running("This Mac")
	sounds := 0
	var asked []Request
	for i := range 100 {
		asked = append(asked, reasoned(fmt.Sprint(i), "fix-login", "Codex", fmt.Sprintf("h%d.com", i)))
		for _, alert := range only[Alert](a.Observe(start.Add(time.Duration(i)*300*time.Millisecond), snapshotOf(asked...))) {
			if alert.Sound {
				sounds++
			}
		}
	}
	if sounds != 1 {
		t.Errorf("%d sounds in 30 seconds, want 1", sounds)
	}
	// What came in the quiet minute is not passed over.
	due := start.Add(soundEvery)
	if wake := a.NextWake(); !wake.Equal(due) {
		t.Fatalf("NextWake = %v, want %v", wake, due)
	}
	if got := only[Alert](a.Observe(due, snapshotOf(asked...))); len(got) != 1 || !got[0].Sound || got[0].Count != 100 {
		t.Errorf("after the minute: %+v, want one with a sound", got)
	}
	if got := a.Observe(due.Add(soundEvery), snapshotOf(asked...)); len(got) != 0 || !a.NextWake().IsZero() {
		t.Errorf("another minute later: %+v, wake %v, want nothing", got, a.NextWake())
	}
}

func TestAlerter_AnswersInTheQuietMinuteNeedNoSound(t *testing.T) {
	a := running("This Mac")
	first, second := reasoned("1", "fix-login", "Codex", "a.com"), reasoned("2", "fix-login", "Codex", "b.com")
	a.Observe(start, snapshotOf(first))
	a.Observe(start.Add(time.Second), snapshotOf(first, second))
	a.Observe(start.Add(2*time.Second), snapshotOf(first))
	if got := only[Alert](a.Observe(start.Add(soundEvery), snapshotOf(first))); len(got) != 0 {
		t.Errorf("alerts = %+v, want none: the user knows of the first", got)
	}
}

func TestAlerter_SaysWhatCouldNotBeRead(t *testing.T) {
	snapshot := snapshotOf()
	snapshot.Sandboxes = []Sandbox{{Name: "one", Unreadable: true}, {Name: "two"}, {Name: "three", Unreadable: true}}
	got := only[Status](running("This Mac").Observe(start, snapshot))
	if len(got) != 1 || got[0].Error != "The requests of 2 sandboxes could not be read." {
		t.Errorf("status = %+v", got)
	}
}
