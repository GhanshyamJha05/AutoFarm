package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthEndpoint(t *testing.T) {
	server := NewServer()
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	w := httptest.NewRecorder()

	server.Routes().ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}

	var res map[string]string
	_ = json.NewDecoder(w.Body).Decode(&res)
	if res["status"] != "ok" {
		t.Fatalf("expected status ok, got %s", res["status"])
	}
}

func TestAuthAndCloudSaves(t *testing.T) {
	server := NewServer()

	// 1. Register
	regBody, _ := json.Marshal(map[string]string{
		"email":        "farmer@autofarm.io",
		"password":     "supersecret123",
		"display_name": "AgriDev",
	})
	w := httptest.NewRecorder()
	server.Routes().ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewReader(regBody)))

	if w.Code != http.StatusCreated {
		t.Fatalf("registration failed, got %d", w.Code)
	}

	var authRes struct {
		Token string `json:"token"`
		User  User   `json:"user"`
	}
	_ = json.NewDecoder(w.Body).Decode(&authRes)
	if authRes.Token == "" || authRes.User.DisplayName != "AgriDev" {
		t.Fatalf("invalid auth response: %+v", authRes)
	}

	// 2. Sync Save Slot
	saveBody, _ := json.Marshal(CloudSave{
		Code:          "plant('hay')",
		CurrentLevel:  "lvl_01",
		UnlockedNodes: []string{"t1_grass_harvest"},
		Coins:         100,
	})
	reqSave := httptest.NewRequest(http.MethodPost, "/api/saves/sync", bytes.NewReader(saveBody))
	reqSave.Header.Set("Authorization", "Bearer "+authRes.Token)
	wSave := httptest.NewRecorder()
	server.Routes().ServeHTTP(wSave, reqSave)

	if wSave.Code != http.StatusOK {
		t.Fatalf("save sync failed: %d (%s)", wSave.Code, wSave.Body.String())
	}

	// 3. Load Save Slot
	reqLoad := httptest.NewRequest(http.MethodGet, "/api/saves/load", nil)
	reqLoad.Header.Set("Authorization", "Bearer "+authRes.Token)
	wLoad := httptest.NewRecorder()
	server.Routes().ServeHTTP(wLoad, reqLoad)

	if wLoad.Code != http.StatusOK {
		t.Fatalf("save load failed: %d", wLoad.Code)
	}
	var loaded struct {
		Save CloudSave `json:"save"`
	}
	_ = json.NewDecoder(wLoad.Body).Decode(&loaded)
	if loaded.Save.Coins != 100 || loaded.Save.CurrentLevel != "lvl_01" {
		t.Fatalf("loaded save mismatch: %+v", loaded.Save)
	}
}

func TestAntiCheatReplayVerificationAndLeaderboard(t *testing.T) {
	server := NewServer()

	// Legitimate score submission
	validReq, _ := json.Marshal(ReplayVerificationRequest{
		LevelID:         "lvl_01",
		Code:            "plant('hay')\nmove('east')",
		Seed:            1337,
		ClaimedTicks:    400,
		InitialGridSize: 3,
	})

	w := httptest.NewRecorder()
	server.Routes().ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/leaderboard/submit", bytes.NewReader(validReq)))
	if w.Code != http.StatusOK {
		t.Fatalf("score submission failed: %d (%s)", w.Code, w.Body.String())
	}

	// Tampered / Impossible score (claiming 1 tick for 10 movements)
	hackedReq, _ := json.Marshal(ReplayVerificationRequest{
		LevelID: "lvl_01",
		Code: `
move('east')
move('east')
move('east')
move('east')
move('east')
`,
		Seed:            1337,
		ClaimedTicks:    1, // Physically impossible!
		InitialGridSize: 3,
	})

	wHacked := httptest.NewRecorder()
	server.Routes().ServeHTTP(wHacked, httptest.NewRequest(http.MethodPost, "/api/leaderboard/submit", bytes.NewReader(hackedReq)))
	if wHacked.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for tampered score, got %d", wHacked.Code)
	}
}

func TestAntiCheatLoopHandling(t *testing.T) {
	server := NewServer()

	// A for loop with 100 moves should cost 100 * 200 = 20,000 ticks
	loopReq, _ := json.Marshal(ReplayVerificationRequest{
		LevelID:         "lvl_01",
		Code: `
for i in range(100):
    move("east")
`,
		Seed:            1337,
		ClaimedTicks:    20000,
		InitialGridSize: 3,
	})

	w := httptest.NewRecorder()
	server.Routes().ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/verify", bytes.NewReader(loopReq)))
	if w.Code != http.StatusOK {
		t.Fatalf("verify failed: %d (%s)", w.Code, w.Body.String())
	}
	var res ReplayVerificationResult
	_ = json.NewDecoder(w.Body).Decode(&res)
	if !res.Valid {
		t.Fatalf("loop verification should be valid, got: %s", res.Reason)
	}
	if res.SimulatedTicks != 20000 {
		t.Fatalf("expected 20000 simulated ticks for 100 moves, got %d", res.SimulatedTicks)
	}

	// Claimed ticks too low (1 tick for 100 moves in a loop) should be rejected
	lowReq, _ := json.Marshal(ReplayVerificationRequest{
		LevelID:         "lvl_01",
		Code: `
for i in range(100):
    move("east")
`,
		Seed:            1337,
		ClaimedTicks:    1,
		InitialGridSize: 3,
	})

	wLow := httptest.NewRecorder()
	server.Routes().ServeHTTP(wLow, httptest.NewRequest(http.MethodPost, "/api/verify", bytes.NewReader(lowReq)))
	if wLow.Code != http.StatusOK {
		t.Fatalf("verify failed: %d (%s)", wLow.Code, wLow.Body.String())
	}
	var lowRes ReplayVerificationResult
	_ = json.NewDecoder(wLow.Body).Decode(&lowRes)
	if lowRes.Valid {
		t.Fatalf("claimed ticks too low should be invalid")
	}

	// While loop should also be counted
	whileReq, _ := json.Marshal(ReplayVerificationRequest{
		LevelID:         "lvl_01",
		Code: `
count = 0
while count < 10:
    move("east")
    count = count + 1
`,
		Seed:            1337,
		ClaimedTicks:    4000,
		InitialGridSize: 3,
	})

	wWhile := httptest.NewRecorder()
	server.Routes().ServeHTTP(wWhile, httptest.NewRequest(http.MethodPost, "/api/verify", bytes.NewReader(whileReq)))
	if wWhile.Code != http.StatusOK {
		t.Fatalf("verify failed: %d (%s)", wWhile.Code, wWhile.Body.String())
	}
	var whileRes ReplayVerificationResult
	_ = json.NewDecoder(wWhile.Body).Decode(&whileRes)
	if !whileRes.Valid {
		t.Fatalf("while loop verification should be valid, got: %s", whileRes.Reason)
	}
	// 10 iterations * (move 200 + count += 1 arithmetic/variable ops) ~= 2000+
	if whileRes.SimulatedTicks < 2000 {
		t.Fatalf("expected while loop to cost at least 2000 ticks, got %d", whileRes.SimulatedTicks)
	}
}

func TestAntiCheatCodeParseError(t *testing.T) {
	server := NewServer()

	// Invalid Python-like code should be rejected
	badReq, _ := json.Marshal(ReplayVerificationRequest{
		LevelID:         "lvl_01",
		Code: `this is not valid python code !!!`,
		Seed:            1337,
		ClaimedTicks:    100,
		InitialGridSize: 3,
	})

	w := httptest.NewRecorder()
	server.Routes().ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/verify", bytes.NewReader(badReq)))
	if w.Code != http.StatusOK {
		t.Fatalf("verify failed: %d (%s)", w.Code, w.Body.String())
	}
	var res ReplayVerificationResult
	_ = json.NewDecoder(w.Body).Decode(&res)
	if res.Valid {
		t.Fatalf("invalid code should be rejected")
	}
}
