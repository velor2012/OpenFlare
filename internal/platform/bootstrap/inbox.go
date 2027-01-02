// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package bootstrap

import (
	"sync"

	admin_inbox "github.com/Rain-kl/OpenFlare/internal/apps/admin/inbox"
	admin_push "github.com/Rain-kl/OpenFlare/internal/apps/admin/push"
	"github.com/Rain-kl/OpenFlare/internal/listener"
)

var (
	registerInboxForwardingOnce sync.Once
	registerInboxNodeOnce       sync.Once
	registerInboxTaskOnce       sync.Once
)

// RegisterInboxForwardingListener wires newly created inbox messages to push forwarding evaluation.
func RegisterInboxForwardingListener() {
	registerInboxForwardingOnce.Do(func() {
		listener.OnInboxMessageCreated(admin_push.HandleInboxMessageCreated)
	})
}

// RegisterInboxNodeListeners subscribes inbox publishing to node connection and runtime health transitions.
func RegisterInboxNodeListeners() {
	registerInboxNodeOnce.Do(admin_inbox.RegisterNodeListeners)
}

func registerInboxTaskListener() {
	registerInboxTaskOnce.Do(admin_inbox.RegisterTaskListeners)
}
