# Security Notes

This file summarizes security controls and recommended operational practices for Softora Queue.

## Current controls in the application

### Authentication and identity

- Discord OAuth is the primary account authentication method.
- Steam OpenID linking supports game identity verification.
- FiveM server communication uses API key authentication.

### Transport and browser controls

- security headers are configured in Next.js runtime,
- CSP is configured to limit script/frame/resource origins,
- websocket traffic is expected over secure channels in production.

### Queue and abuse controls

- identity checks can enforce steam/discord matching,
- connection logs and fingerprints support abuse investigation,
- ban and user flag systems assist with ban-evasion detection.

## Operational recommendations

- always run behind HTTPS with valid TLS,
- rotate API keys if leaked,
- restrict server endpoint access by network rules when possible,
- reduce logging exposure for query parameters containing secrets,
- enforce least-privilege for database and hosting credentials,
- monitor logs for repeated authorization failures.

## Security disclosure

If you identify a security issue, report it privately:

- General contact: info@softora.com.np
- Security/legal escalation: rojin@softora.com.np

Please avoid public disclosure until the issue is reviewed and patched.
