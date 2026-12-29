package live

import (
	"cmp"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"
)

const (
	// holdBack is how long a request without a reason waits before it is
	// alerted. The gateway drafts one the moment a connection is blocked, and
	// an agent that explains itself does so shortly after.
	holdBack = 30 * time.Second
	// soundEvery limits how often one sandbox may interrupt the user.
	soundEvery = time.Minute
	// summaryID is the alert for what was already waiting at the start.
	summaryID = "summary"
	// maxHosts is how many sites an alert for several requests names.
	maxHosts = 3
)

// Event is something for the Mac app to show: an Alert, a Withdraw or a
// Status.
type Event any

// Alert is a notification to show, or to replace if its ID is already shown.
// There is one per sandbox, however many requests it has.
type Alert struct {
	Type      string `json:"type"`
	ID        string `json:"id"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	Workspace string `json:"workspace,omitempty"`
	Sandbox   string `json:"sandbox,omitempty"`
	// RequestID is set when the alert is about one request, which can then be
	// denied from it.
	RequestID string `json:"requestId,omitempty"`
	// CanReply says that an agent asked, and so reads why it was denied. Nobody
	// waits for the answer to a request that OpenShell drafted.
	CanReply bool `json:"canReply"`
	Count    int  `json:"count"`
	// Sound is false for what is not to interrupt: news about something the
	// user was already told, or of a sandbox that interrupted just before.
	Sound bool `json:"sound"`
}

// Withdraw takes back an alert whose requests have all been answered.
type Withdraw struct {
	Type string `json:"type"`
	ID   string `json:"id"`
}

// Status is what the menu bar shows.
type Status struct {
	Type      string `json:"type"`
	Place     string `json:"place"`
	Error     string `json:"error,omitempty"`
	Items     []Item `json:"items"`
	Waiting   int    `json:"waiting"`
	Connected bool   `json:"connected"`
}

// Item is one waiting request in the menu.
type Item struct {
	Workspace string `json:"workspace"`
	Sandbox   string `json:"sandbox"`
	RequestID string `json:"requestId"`
	Title     string `json:"title"`
	Detail    string `json:"detail"`
}

// Alerter turns snapshots into alerts. It holds no clock: the caller says
// what time it is, and asks NextWake when to come back without news.
type Alerter struct {
	firstSeen map[string]time.Time
	told      map[string]bool
	// unheard are the requests told without a sound, for later.
	unheard   map[string]bool
	shown     map[string]Alert
	lastSound map[string]time.Time
	summary   map[string]bool
	status    *Status
	wake      time.Time
	place     string
	started   bool
}

// NewAlerter makes an alerter for agents that run in the named place.
func NewAlerter(place string) *Alerter {
	return &Alerter{
		place:     place,
		firstSeen: map[string]time.Time{},
		told:      map[string]bool{},
		unheard:   map[string]bool{},
		shown:     map[string]Alert{},
		lastSound: map[string]time.Time{},
	}
}

// NextWake is when a request that is held back becomes due, or zero.
func (a *Alerter) NextWake() time.Time { return a.wake }

// Observe takes the newest snapshot and returns what changed for the user.
func (a *Alerter) Observe(now time.Time, snapshot Snapshot) []Event {
	var events []Event
	if status := a.statusOf(snapshot); a.status == nil || !reflect.DeepEqual(*a.status, status) {
		a.status = &status
		events = append(events, status)
	}
	a.wake = time.Time{}
	// While the gateway is away nothing is known to be answered.
	if !snapshot.Connected {
		return events
	}

	a.forgetAnswered(snapshot.Requests)
	order, bySandbox := groupBySandbox(snapshot.Requests)
	if !a.started {
		a.started = true
		if alert, several := a.summarize(order, bySandbox); several {
			events = append(events, alert)
		}
	}
	if a.summary != nil && len(a.summary) == 0 {
		a.summary = nil
		events = append(events, Withdraw{Type: "withdraw", ID: summaryID})
	}

	for _, key := range order {
		if alert, changed := a.alertFor(now, key, bySandbox[key]); changed {
			events = append(events, alert)
		}
	}
	for key := range a.shown {
		if len(bySandbox[key]) == 0 {
			delete(a.shown, key)
			events = append(events, Withdraw{Type: "withdraw", ID: key})
		}
	}
	for key, at := range a.lastSound {
		if now.Sub(at) >= soundEvery {
			delete(a.lastSound, key)
		}
	}
	return events
}

func (a *Alerter) statusOf(snapshot Snapshot) Status {
	status := Status{
		Type: "status", Place: a.place, Connected: snapshot.Connected, Error: snapshot.Error,
		Waiting: len(snapshot.Requests), Items: []Item{},
	}
	unread := 0
	for i := range snapshot.Sandboxes {
		if snapshot.Sandboxes[i].Unreadable {
			unread++
		}
	}
	if snapshot.Connected && unread > 0 {
		status.Error = fmt.Sprintf("The requests of %d sandboxes could not be read.", unread)
		if unread == 1 {
			status.Error = "The requests of 1 sandbox could not be read."
		}
	}
	requests := oldestFirst(snapshot.Requests)
	for i := range requests {
		request := &requests[i]
		detail := fmt.Sprintf("%s, sandbox %s", a.place, request.Sandbox)
		if repeats := times(request.Hits); repeats != "" {
			detail += "," + repeats
		}
		status.Items = append(status.Items, Item{
			Workspace: request.Workspace, Sandbox: request.Sandbox, RequestID: request.ID,
			Title: titleOf(request), Detail: detail,
		})
	}
	return status
}

// oldestFirst is a sorted copy, with the requests of an unknown age last.
func oldestFirst(requests []Request) []Request {
	sorted := slices.Clone(requests)
	slices.SortStableFunc(sorted, func(a, b Request) int {
		if a.Asked == 0 || b.Asked == 0 {
			return cmp.Compare(b.Asked, a.Asked)
		}
		return cmp.Compare(a.Asked, b.Asked)
	})
	return sorted
}

func (a *Alerter) forgetAnswered(requests []Request) {
	pending := make(map[string]bool, len(requests))
	for i := range requests {
		pending[requests[i].ID] = true
	}
	for id := range a.firstSeen {
		if !pending[id] {
			delete(a.firstSeen, id)
			delete(a.told, id)
			delete(a.unheard, id)
			delete(a.summary, id)
		}
	}
}

// summarize is one alert for everything that was waiting before the app
// started, if that is more than one sandbox's.
func (a *Alerter) summarize(order []string, bySandbox map[string][]Request) (Alert, bool) {
	var agents []string
	count := 0
	for _, key := range order {
		for i := range bySandbox[key] {
			// Old enough: whatever reason it was going to get, it has.
			a.firstSeen[bySandbox[key][i].ID] = time.Time{}
			count++
		}
		agents = appendNew(agents, bySandbox[key][0].Agent)
	}
	if len(order) < 2 {
		return Alert{}, false
	}
	a.summary = map[string]bool{}
	for id := range a.firstSeen {
		a.summary[id] = true
		a.told[id] = true
	}
	return Alert{
		Type: "alert", ID: summaryID, Count: count, Sound: true,
		Title: fmt.Sprintf("%d Requests Are Waiting", count),
		Body:  fmt.Sprintf("%s. From %s.", a.place, inWords(agents, maxHosts)),
	}, true
}

// alertFor is the alert for one sandbox, if it differs from the one shown.
func (a *Alerter) alertFor(now time.Time, key string, requests []Request) (Alert, bool) {
	var due []Request
	news, unheard := false, false
	for i := range requests {
		request := &requests[i]
		seen, known := a.firstSeen[request.ID]
		if !known {
			seen = now
			a.firstSeen[request.ID] = now
		}
		if at := seen.Add(holdBack); request.Reason == "" && now.Before(at) {
			a.wakeAt(at)
			continue
		}
		due = append(due, *request)
		if !a.told[request.ID] {
			a.told[request.ID] = true
			a.unheard[request.ID] = true
			news = true
		}
		unheard = unheard || a.unheard[request.ID]
	}
	sound := false
	if unheard {
		if last, recent := a.lastSound[key]; recent && now.Sub(last) < soundEvery {
			a.wakeAt(last.Add(soundEvery))
		} else {
			sound = true
			a.lastSound[key] = now
			for i := range due {
				delete(a.unheard, due[i].ID)
			}
		}
	}
	shown, isShown := a.shown[key]
	if len(due) == 0 || !news && !sound && !isShown {
		return Alert{}, false
	}
	alert := a.describe(key, due)
	// Whether it made a sound is not a difference.
	alert.Sound = shown.Sound
	if !news && !sound && alert == shown {
		return Alert{}, false
	}
	alert.Sound = sound
	a.shown[key] = alert
	return alert, true
}

func (a *Alerter) wakeAt(at time.Time) {
	if a.wake.IsZero() || at.Before(a.wake) {
		a.wake = at
	}
}

func (a *Alerter) describe(key string, requests []Request) Alert {
	first := &requests[0]
	alert := Alert{
		Type: "alert", ID: key, Workspace: first.Workspace, Sandbox: first.Sandbox, Count: len(requests),
	}
	where := fmt.Sprintf("%s, sandbox %s.", a.place, first.Sandbox)
	if len(requests) > 1 {
		var hosts []string
		for i := range requests {
			hosts = appendNew(hosts, siteOf(&requests[i]))
		}
		alert.Title = fmt.Sprintf("%s Has %d Requests", first.Agent, len(requests))
		alert.Body = fmt.Sprintf("%s %s.", where, inWords(hosts, maxHosts))
		return alert
	}
	alert.RequestID = first.ID
	alert.CanReply = first.Reason != ""
	alert.Title = titleOf(first)
	parts := []string{where}
	if first.Reason != "" {
		parts = append(parts, fmt.Sprintf("Agent says: “%s”", first.Reason))
		if first.Program != "" {
			parts = append(parts, fmt.Sprintf("Program: %s.", first.Program))
		}
	} else {
		parts = append(parts, "No reason given.")
		if first.Program != "" {
			parts = append(parts, fmt.Sprintf("%s was blocked%s.", first.Program, times(first.Hits)))
		}
	}
	if first.Caution != "" {
		parts = append(parts, "Look closer: "+first.Caution)
	}
	alert.Body = strings.Join(parts, " ")
	return alert
}

func titleOf(request *Request) string {
	return fmt.Sprintf("%s Wants %s", request.Agent, siteOf(request))
}

// siteOf is the host, with its port where that is not the web's.
func siteOf(request *Request) string {
	if request.Port == 0 || request.Port == 443 || request.Port == 80 {
		return request.Host
	}
	return fmt.Sprintf("%s:%d", request.Host, request.Port)
}

func times(n int32) string {
	if n < 2 {
		return ""
	}
	return fmt.Sprintf(" %d times", n)
}

func groupBySandbox(requests []Request) (order []string, bySandbox map[string][]Request) {
	bySandbox = map[string][]Request{}
	for i := range requests {
		key := requests[i].Workspace + "/" + requests[i].Sandbox
		if _, seen := bySandbox[key]; !seen {
			order = append(order, key)
		}
		bySandbox[key] = append(bySandbox[key], requests[i])
	}
	return order, bySandbox
}

func appendNew(list []string, item string) []string {
	for _, have := range list {
		if have == item {
			return list
		}
	}
	return append(list, item)
}

// inWords joins names as a sentence does, and counts those beyond limit.
func inWords(names []string, limit int) string {
	if len(names) > limit {
		names = append(append([]string{}, names[:limit]...), fmt.Sprintf("%d more", len(names)-limit))
	}
	if len(names) < 2 {
		return strings.Join(names, "")
	}
	return strings.Join(names[:len(names)-1], ", ") + " and " + names[len(names)-1]
}
