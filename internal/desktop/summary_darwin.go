//go:build darwin && !ios

package desktop

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
)

// On a Mac the preview summaries are written by pelton-summarize, a small
// Swift program that sits beside the app's own binary and talks to the Mac's
// language model (Apple Intelligence). A build without it, or a Mac without
// the model, has no summaries.

// summaryHelperName is the program's file name inside Contents/MacOS.
const summaryHelperName = "pelton-summarize"

// summaryAvailableFor is how long an answer about the model is believed.
const summaryAvailableFor = time.Minute

var macSummary summaryHelper

// summaryHelper is the running helper, started with the first summary and
// kept for the next.
type summaryHelper struct {
	mu  sync.Mutex
	cmd *exec.Cmd
	in  io.WriteCloser
	out *bufio.Reader

	asked     time.Time
	available bool
}

type summaryRequest struct {
	Instructions string `json:"instructions"`
	Mail         string `json:"mail"`
}

type summaryReply struct {
	Status int    `json:"status"`
	Text   string `json:"text"`
}

// summaryHelperPath is where the helper is, or "" when this build has none.
func summaryHelperPath() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	path := filepath.Join(filepath.Dir(exe), summaryHelperName)
	if info, err := os.Stat(path); err != nil || info.IsDir() {
		return ""
	}
	return path
}

// mobileSummaryAvailable reports whether the Mac's own language model is
// there and ready.
func mobileSummaryAvailable() bool {
	h := &macSummary
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.asked.IsZero() && time.Since(h.asked) < summaryAvailableFor {
		return h.available
	}
	h.asked = time.Now()
	h.available = false
	if path := summaryHelperPath(); path != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		h.available = exec.CommandContext(ctx, path, "--available").Run() == nil
	}
	return h.available
}

// mobileSummarize has the Mac's language model write the preview line of a
// mail, and says what the attempt came to. It waits for the model.
func mobileSummarize(instructions, mail string) (string, int) {
	h := &macSummary
	in, out, err := h.pipes()
	if err != nil {
		return "", summaryNotNow
	}
	line, err := json.Marshal(summaryRequest{Instructions: instructions, Mail: mail})
	if err != nil {
		return "", summaryNotNow
	}
	if _, err := in.Write(append(line, '\n')); err != nil {
		h.stop()
		return "", summaryNotNow
	}
	answer, err := out.ReadBytes('\n')
	if err != nil {
		h.stop()
		return "", summaryNotNow
	}
	var reply summaryReply
	if err := json.Unmarshal(answer, &reply); err != nil {
		h.stop()
		return "", summaryNotNow
	}
	return reply.Text, reply.Status
}

// mobileSummarizeStop stops the summary being written by ending the helper;
// the next summary starts it again.
func mobileSummarizeStop() { macSummary.stop() }

// pipes returns the running helper's input and output, starting it first
// when it is not running.
func (h *summaryHelper) pipes() (io.Writer, *bufio.Reader, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.cmd != nil {
		return h.in, h.out, nil
	}
	path := summaryHelperPath()
	if path == "" {
		return nil, nil, os.ErrNotExist
	}
	cmd := exec.Command(path)
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, nil, err
	}
	h.cmd, h.in, h.out = cmd, in, bufio.NewReader(out)
	return h.in, h.out, nil
}

// stop ends the helper, whatever it is doing.
func (h *summaryHelper) stop() {
	h.mu.Lock()
	cmd := h.cmd
	h.cmd, h.in, h.out = nil, nil, nil
	h.mu.Unlock()
	if cmd == nil {
		return
	}
	_ = cmd.Process.Kill()
	go func() { _ = cmd.Wait() }()
}
