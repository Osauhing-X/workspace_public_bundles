# Management handler

The private UI uses the Core data handler and package file API. The bearer secret stays in package state. The server authenticates checkout using the order secret. The browser receives a hosted Stripe checkout URL. Management requires server confirmation of the payment and matching installation. All management requests use the fixed HTTPS order endpoint and refuse redirects. No cross-package actions are exported.
