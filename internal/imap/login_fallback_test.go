package imap

import (
	"bufio"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/emersion/go-imap/v2/imapclient"
)

// fakeIMAP is a minimal TLS imap server whose misbehaviour is set per test.
type fakeIMAP struct {
	caps string
	// capsByConn overrides caps for the first connections, in order.
	capsByConn []string
	// closeOnFirstConn is closeOn for the first connection only.
	closeOnFirstConn map[string]bool
	// closeOn lists commands the server answers by hanging up.
	closeOn map[string]bool
	// closeOnEarlyBytes hangs up when the client writes before the greeting.
	closeOnEarlyBytes bool
	// closeOnNonSyncLiteral hangs up on a {n+} literal.
	closeOnNonSyncLiteral bool
	// replyBad answers these commands with BAD.
	replyBad map[string]bool
	user     string
	password string

	mu       sync.Mutex
	conns    int
	commands []string
	alpn     []string
}

// start listens on a loopback port and returns the config that reaches it.
func (f *fakeIMAP) start(t *testing.T) Config {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "127.0.0.1"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(time.Hour),
		IPAddresses:  []net.IP{net.ParseIP("127.0.0.1")},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatalf("cert: %v", err)
	}
	cert := tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}

	ln, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{
		Certificates: []tls.Certificate{cert},
		NextProtos:   []string{"imap"},
	})
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go f.serve(conn)
		}
	}()

	port := ln.Addr().(*net.TCPAddr).Port
	return Config{
		Host:               "127.0.0.1",
		Port:               port,
		Username:           f.user,
		Password:           f.password,
		InsecureSkipVerify: true,
	}
}

func (f *fakeIMAP) record(cmd string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.commands = append(f.commands, cmd)
}

func (f *fakeIMAP) seen() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.commands...)
}

func (f *fakeIMAP) connections() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.conns
}

func (f *fakeIMAP) serve(conn net.Conn) {
	defer conn.Close()
	tc := conn.(*tls.Conn)
	if err := tc.Handshake(); err != nil {
		return
	}
	f.mu.Lock()
	f.conns++
	index := f.conns - 1
	f.alpn = append(f.alpn, tc.ConnectionState().NegotiatedProtocol)
	f.mu.Unlock()
	caps := f.caps
	if index < len(f.capsByConn) {
		caps = f.capsByConn[index]
	}
	closeOn := f.closeOn
	if index == 0 && f.closeOnFirstConn != nil {
		closeOn = f.closeOnFirstConn
	}

	br := bufio.NewReader(conn)
	if f.closeOnEarlyBytes {
		_ = conn.SetReadDeadline(time.Now().Add(150 * time.Millisecond))
		if _, err := br.Peek(1); err == nil {
			return
		}
		_ = conn.SetReadDeadline(time.Time{})
	}
	fmt.Fprintf(conn, "* OK [CAPABILITY %s] ready\r\n", caps)

	for {
		line, err := br.ReadString('\n')
		if err != nil {
			return
		}
		tag, rest, _ := strings.Cut(strings.TrimRight(line, "\r\n"), " ")
		name, args, _ := strings.Cut(rest, " ")
		name = strings.ToUpper(name)
		if closeOn[name] {
			f.record(name + " (closed)")
			return
		}
		if f.replyBad[name] {
			f.record(name + " (bad)")
			fmt.Fprintf(conn, "%s BAD not now\r\n", tag)
			continue
		}
		switch name {
		case "CAPABILITY":
			fmt.Fprintf(conn, "* CAPABILITY %s\r\n%s OK done\r\n", caps, tag)
		case "LOGIN":
			user, pass, ok := f.readLoginArgs(conn, br, args)
			if !ok {
				return
			}
			f.record("LOGIN")
			f.finishAuth(conn, tag, user, pass)
		case "AUTHENTICATE":
			mech, ir, _ := strings.Cut(args, " ")
			if !strings.EqualFold(mech, "PLAIN") {
				fmt.Fprintf(conn, "%s NO unsupported\r\n", tag)
				continue
			}
			if ir == "" {
				fmt.Fprint(conn, "+ \r\n")
				l, err := br.ReadString('\n')
				if err != nil {
					return
				}
				ir = strings.TrimRight(l, "\r\n")
			}
			raw, err := base64.StdEncoding.DecodeString(ir)
			if err != nil {
				fmt.Fprintf(conn, "%s BAD bad base64\r\n", tag)
				continue
			}
			parts := strings.Split(string(raw), "\x00")
			if len(parts) != 3 {
				fmt.Fprintf(conn, "%s BAD bad plain\r\n", tag)
				continue
			}
			f.record("AUTHENTICATE PLAIN")
			f.finishAuth(conn, tag, parts[1], parts[2])
		default:
			fmt.Fprintf(conn, "%s BAD unknown\r\n", tag)
		}
	}
}

func (f *fakeIMAP) finishAuth(conn net.Conn, tag, user, pass string) {
	if user == f.user && pass == f.password {
		fmt.Fprintf(conn, "%s OK [CAPABILITY IMAP4rev1] logged in\r\n", tag)
		return
	}
	fmt.Fprintf(conn, "%s NO [AUTHENTICATIONFAILED] bad credentials\r\n", tag)
}

// readLoginArgs reads the two LOGIN arguments, each a quoted string or a
// literal. It reports false when the connection should be dropped.
func (f *fakeIMAP) readLoginArgs(conn net.Conn, br *bufio.Reader, first string) (string, string, bool) {
	var out []string
	rest := first
	for len(out) < 2 {
		rest = strings.TrimLeft(rest, " ")
		switch {
		case strings.HasPrefix(rest, "\""):
			end := strings.Index(rest[1:], "\"")
			out = append(out, rest[1:1+end])
			rest = rest[end+2:]
		case strings.HasPrefix(rest, "{"):
			end := strings.Index(rest, "}")
			spec := rest[1:end]
			nonSync := strings.HasSuffix(spec, "+")
			n, err := strconv.Atoi(strings.TrimSuffix(spec, "+"))
			if err != nil {
				return "", "", false
			}
			if nonSync && f.closeOnNonSyncLiteral {
				f.record("LOGIN (non-synchronizing literal, closed)")
				return "", "", false
			}
			if !nonSync {
				fmt.Fprint(conn, "+ go ahead\r\n")
			}
			buf := make([]byte, n)
			if _, err := io.ReadFull(br, buf); err != nil {
				return "", "", false
			}
			out = append(out, string(buf))
			tail, err := br.ReadString('\n')
			if err != nil {
				return "", "", false
			}
			rest = strings.TrimRight(tail, "\r\n")
		default:
			return "", "", false
		}
	}
	return out[0], out[1], true
}

func newFake() *fakeIMAP {
	return &fakeIMAP{
		caps:     "IMAP4rev1 AUTH=PLAIN SASL-IR",
		user:     "me@example.com",
		password: "secret",
	}
}

func TestLoginUsesLoginWhenAdvertised(t *testing.T) {
	f := newFake()
	f.closeOn = map[string]bool{"AUTHENTICATE": true}
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	if got := f.seen(); len(got) != 1 || got[0] != "LOGIN" {
		t.Errorf("commands = %v, want [LOGIN]", got)
	}
	if f.connections() != 1 {
		t.Errorf("connections = %d, want 1", f.connections())
	}
}

func TestLoginUsesPlainWhenLoginIsDisabled(t *testing.T) {
	f := newFake()
	f.caps = "IMAP4rev1 LOGINDISABLED AUTH=PLAIN"
	f.closeOn = map[string]bool{"LOGIN": true}
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	if got := f.seen(); len(got) != 1 || got[0] != "AUTHENTICATE PLAIN" {
		t.Errorf("commands = %v, want [AUTHENTICATE PLAIN]", got)
	}
}

func TestLoginWithoutAnyMechanismNamesTheStep(t *testing.T) {
	f := newFake()
	f.caps = "IMAP4rev1 LOGINDISABLED"
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	err = c.Login()
	if !errors.Is(err, errNoMechanism) {
		t.Fatalf("err = %v, want errNoMechanism", err)
	}
	if f.connections() != 1 {
		t.Errorf("connections = %d, want no second attempt", f.connections())
	}
}

func TestLoginFallsBackToPlainWhenLoginDropsTheConnection(t *testing.T) {
	f := newFake()
	f.closeOn = map[string]bool{"LOGIN": true}
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	got := f.seen()
	if len(got) != 2 || got[0] != "LOGIN (closed)" || got[1] != "AUTHENTICATE PLAIN" {
		t.Errorf("commands = %v", got)
	}
	if f.connections() != 2 {
		t.Errorf("connections = %d, want 2", f.connections())
	}
	f.mu.Lock()
	alpn := f.alpn
	f.mu.Unlock()
	if len(alpn) != 2 || alpn[0] != "imap" || alpn[1] != "" {
		t.Errorf("negotiated ALPN = %q, want imap then none", alpn)
	}
}

func TestLoginNamesPlainWhenItIsTheOnlyMechanismAndAnswersBad(t *testing.T) {
	f := newFake()
	f.caps = "IMAP4rev1 AUTH=PLAIN LOGINDISABLED"
	f.replyBad = map[string]bool{"AUTHENTICATE": true}
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	err = c.Login()
	if err == nil {
		t.Fatal("login succeeded")
	}
	msg := err.Error()
	if !strings.Contains(msg, "AUTHENTICATE PLAIN") {
		t.Errorf("error %q does not name the failed step", msg)
	}
}

func TestLoginFallsBackToLoginWhenPlainDropsTheConnection(t *testing.T) {
	f := newFake()
	f.capsByConn = []string{"IMAP4rev1 LOGINDISABLED AUTH=PLAIN", "IMAP4rev1 AUTH=PLAIN"}
	f.closeOnFirstConn = map[string]bool{"AUTHENTICATE": true}
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	got := f.seen()
	if len(got) != 2 || got[0] != "AUTHENTICATE (closed)" || got[1] != "LOGIN" {
		t.Errorf("commands = %v", got)
	}
}

func TestLoginReportsBothStepsWhenBothDropTheConnection(t *testing.T) {
	f := newFake()
	f.closeOn = map[string]bool{"LOGIN": true, "AUTHENTICATE": true}
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	err = c.Login()
	if err == nil {
		t.Fatal("login succeeded")
	}
	if errors.Is(err, ErrAuthFailed) {
		t.Errorf("a dropped connection was reported as a refused password: %v", err)
	}
	msg := err.Error()
	for _, want := range []string{`LOGIN as "me@example.com"`, "AUTHENTICATE PLAIN", io.ErrUnexpectedEOF.Error()} {
		if !strings.Contains(msg, want) {
			t.Errorf("error %q does not contain %q", msg, want)
		}
	}
	if f.connections() != 2 {
		t.Errorf("connections = %d, want exactly one retry", f.connections())
	}
}

func TestLoginWrongPasswordIsNotRetried(t *testing.T) {
	f := newFake()
	f.password = "secret"
	cfg := f.start(t)
	cfg.Password = "wrong"

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	err = c.Login()
	if !errors.Is(err, ErrAuthFailed) {
		t.Fatalf("err = %v, want ErrAuthFailed", err)
	}
	if f.connections() != 1 {
		t.Errorf("connections = %d, a refused password must not be sent twice", f.connections())
	}
}

func TestLoginWaitsForTheGreeting(t *testing.T) {
	f := newFake()
	f.closeOnEarlyBytes = true
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	if f.connections() != 1 {
		t.Errorf("connections = %d, want 1", f.connections())
	}
}

func TestLoginLiteralIsSynchronizingWithoutLiteralPlus(t *testing.T) {
	f := newFake()
	f.password = "pässword"
	f.closeOnNonSyncLiteral = true
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	if got := f.seen(); len(got) != 1 || got[0] != "LOGIN" {
		t.Errorf("commands = %v, want a single LOGIN", got)
	}
}

func TestLoginFallsBackWhenANonSynchronizingLiteralDropsTheConnection(t *testing.T) {
	f := newFake()
	f.caps = "IMAP4rev1 AUTH=PLAIN LITERAL+"
	f.password = "pässword"
	f.closeOnNonSyncLiteral = true
	cfg := f.start(t)

	c, err := Connect(cfg)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer c.Close()
	if err := c.Login(); err != nil {
		t.Fatalf("login: %v", err)
	}
	got := f.seen()
	if len(got) != 2 || got[1] != "AUTHENTICATE PLAIN" {
		t.Errorf("commands = %v, want the literal dropped then AUTHENTICATE PLAIN", got)
	}
}

func TestLoginReportsAGreetingThatNeverComes(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()
	conn, err := net.Dial("tcp", ln.Addr().String())
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	server, err := ln.Accept()
	if err != nil {
		t.Fatalf("accept: %v", err)
	}
	_ = server.Close()

	c := &Client{raw: imapclient.New(conn, nil), cfg: Config{Username: "u", Password: "p"}}
	defer c.raw.Close()
	_, err = c.attemptLogin(nil)
	if err == nil || !strings.Contains(err.Error(), "greeting") {
		t.Errorf("err = %v, want it to name the greeting step", err)
	}
}
