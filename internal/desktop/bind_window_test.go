package desktop

import (
	"context"
	"testing"
)

func TestCallingWindowWithoutAnyWindow(t *testing.T) {
	a := &App{}
	if w := a.callingWindow(context.Background()); w != nil {
		t.Fatalf("callingWindow = %v, want nil", w)
	}
	if a.IsFullscreen(context.Background()) {
		t.Fatal("IsFullscreen with no window reported true")
	}
	a.TitleBarDoubleClick(context.Background())
}
