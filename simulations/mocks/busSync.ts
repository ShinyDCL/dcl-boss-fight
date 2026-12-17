// Stands in for @dcl/sdk/network/message-bus-sync where the SDK's own server validator reads it: only its two
// constants (the rest of that module reaches the runtime).
export const AUTH_SERVER_PEER_ID = 'authoritative-server'
export const DEBUG_NETWORK_MESSAGES = () => false
