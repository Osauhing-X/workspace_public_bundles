# Management handler

The private UI uses the Core data handler and package file API. The bearer secret stays in package state. Only its SHA-256 reference goes to checkout. The payment browser approves that reference after activation. All management requests use the fixed HTTPS order endpoint and refuse redirects. No cross-package actions are exported.
